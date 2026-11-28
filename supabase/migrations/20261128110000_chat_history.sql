-- The backend verifies the owner through Supabase Auth before calling these RPCs.
begin;

alter table public.chat_messages
  add column status text not null default 'completed',
  add column reply_to uuid unique references public.chat_messages(id) on delete cascade,
  add column attempt_id uuid,
  add column generation_started_at timestamptz,
  drop constraint chat_messages_content_check,
  add constraint chat_messages_content_check check (
    char_length(content) <= 16000
    and (char_length(btrim(content)) >= 1 or (role = 'assistant' and status <> 'completed'))
  ) not valid,
  add constraint chat_messages_generation_check check (
    (status = 'completed' and reply_to is null and attempt_id is null and generation_started_at is null)
    or (role = 'assistant' and status in ('pending', 'completed', 'interrupted', 'error')
      and reply_to is not null and attempt_id is not null and generation_started_at is not null)
  );

revoke insert (title) on public.chats from authenticated;
revoke insert (chat_id, content) on public.chat_messages from authenticated;
revoke select on public.chat_messages from authenticated;
grant select (id, chat_id, role, content, created_at, status, reply_to)
  on public.chat_messages to authenticated;

create table app_private.chat_generation_quota (
  owner_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  attempts integer not null check (attempts between 1 and 100),
  primary key (owner_id, day)
);
alter table app_private.chat_generation_quota enable row level security;
revoke all on app_private.chat_generation_quota from public, anon, authenticated, service_role;

create function public.begin_chat_turn(
  p_owner uuid, p_chat uuid, p_new boolean, p_user_message uuid, p_attempt uuid,
  p_text text, p_chat_limit integer, p_message_limit integer, p_daily_limit integer,
  p_context_limit integer
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_chat public.chats;
  v_user public.chat_messages;
  v_answer public.chat_messages;
  v_day date := (now() at time zone 'Europe/Moscow')::date;
  v_run boolean := true;
  v_required integer;
  v_history jsonb := '[]'::jsonb;
begin
  if p_text is not null and (char_length(btrim(p_text)) not between 1 and 4000) then
    raise exception 'invalid_request';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 0));
  select * into v_chat from public.chats c
    where c.id = p_chat and c.owner_id = p_owner for update;

  if not found then
    if not p_new or p_text is null or exists (select 1 from public.chats where id = p_chat) then
      raise exception 'chat_not_found';
    end if;
    if (select count(*) from public.chats where owner_id = p_owner) >= p_chat_limit then
      raise exception 'chat_limit';
    end if;
    insert into public.chats (id, owner_id, title)
      values (p_chat, p_owner, left(regexp_replace(p_text, '[[:space:]]+', ' ', 'g'), 80))
      returning * into v_chat;
  end if;

  update public.chat_messages m set status = 'interrupted'
    from public.chats c
    where c.id = m.chat_id and c.owner_id = p_owner and m.status = 'pending'
      and m.generation_started_at < now() - interval '3 minutes';

  select * into v_user from public.chat_messages
    where id = p_user_message and chat_id = p_chat and role = 'user';
  if found then
    if p_text is not null and v_user.content <> p_text then
      raise exception 'invalid_request';
    end if;
    select * into v_answer from public.chat_messages where reply_to = v_user.id;
    if found and (v_answer.attempt_id = p_attempt or p_text is not null) then
      if v_answer.status = 'pending' then raise exception 'rate_limited'; end if;
      v_run := false;
    elsif p_text is not null or v_user.id is distinct from (
      select id from public.chat_messages where chat_id = p_chat and role = 'user'
        order by created_at desc, id desc limit 1
    ) then
      raise exception 'invalid_request';
    end if;
  elsif p_text is null then
    raise exception 'chat_not_found';
  end if;

  if v_run then
    if exists (
      select 1 from public.chat_messages m join public.chats c on c.id = m.chat_id
      where c.owner_id = p_owner and m.status = 'pending'
    ) then raise exception 'rate_limited'; end if;

    insert into app_private.chat_generation_quota as quota (owner_id, day, attempts)
      values (p_owner, v_day, 1)
      on conflict (owner_id, day) do update set attempts = quota.attempts + 1
        where quota.attempts < p_daily_limit;
    if not found then raise exception 'quota_exceeded'; end if;

    v_required := case when v_user.id is null then 2 when v_answer.id is null then 1 else 0 end;
    if (select count(*) from public.chat_messages where chat_id = p_chat) + v_required > p_message_limit then
      raise exception 'message_limit';
    end if;

    if v_user.id is null then
      insert into public.chat_messages (id, chat_id, content, created_at)
        values (p_user_message, p_chat, p_text, clock_timestamp())
        returning * into v_user;
    end if;

    if v_answer.id is null then
      insert into public.chat_messages (
        chat_id, role, content, status, reply_to, attempt_id, generation_started_at, created_at
      ) values (
        p_chat, 'assistant', '', 'pending', p_user_message, p_attempt, now(), greatest(
          clock_timestamp(), v_user.created_at + interval '1 microsecond'
        )
      ) returning * into v_answer;
    else
      update public.chat_messages set content = '', status = 'pending',
        attempt_id = p_attempt, generation_started_at = now()
        where id = v_answer.id returning * into v_answer;
    end if;

    select coalesce(jsonb_agg(jsonb_build_object('role', role, 'content', content)
      order by created_at, id), '[]'::jsonb)
    into v_history
    from (
      select role, content, created_at, id from public.chat_messages
        where chat_id = p_chat and status = 'completed'
          and ((created_at, id) <= (v_user.created_at, v_user.id))
        order by created_at desc, id desc limit p_context_limit
    ) as context;

    update public.chats set updated_at = now() where id = p_chat;
  end if;

  return jsonb_build_object('run', v_run, 'chatId', p_chat, 'answerId', v_answer.id,
    'text', v_answer.content, 'status', v_answer.status, 'history', v_history);
end;
$$;

create function public.finish_chat_turn(
  p_owner uuid, p_chat uuid, p_answer uuid, p_attempt uuid, p_status text, p_text text
) returns boolean
language sql security definer set search_path = ''
as $$
  with finished as (
    update public.chat_messages m set status = p_status, content = p_text
      from public.chats c
      where m.id = p_answer and m.attempt_id = p_attempt and m.status = 'pending'
        and p_status in ('completed', 'interrupted', 'error')
        and m.chat_id = c.id and c.id = p_chat and c.owner_id = p_owner
      returning 1
  )
  select exists(select 1 from finished);
$$;

revoke all on function public.begin_chat_turn(uuid, uuid, boolean, uuid, uuid, text, integer, integer, integer, integer)
  from public, anon, authenticated;
revoke all on function public.finish_chat_turn(uuid, uuid, uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.begin_chat_turn(uuid, uuid, boolean, uuid, uuid, text, integer, integer, integer, integer)
  to service_role;
grant execute on function public.finish_chat_turn(uuid, uuid, uuid, uuid, text, text)
  to service_role;

commit;

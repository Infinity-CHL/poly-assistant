begin;

-- Only the verified Node.js backend may call the accounting RPCs.
create table app_private.assistant_daily_budget (
  day date primary key,
  attempts integer not null check (attempts > 0),
  reserved_tokens integer not null check (reserved_tokens > 0)
);

create table app_private.assistant_attempts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  attempt_id uuid not null,
  chat_id uuid not null,
  user_message_id uuid not null,
  primary key (owner_id, attempt_id)
);

create table app_private.assistant_provider_slot (
  id integer primary key check (id = 1),
  owner_id uuid,
  attempt_id uuid,
  valid_until timestamptz,
  check (
    (owner_id is null and attempt_id is null and valid_until is null)
    or (owner_id is not null and attempt_id is not null and valid_until is not null)
  )
);

insert into app_private.assistant_provider_slot (id) values (1);

alter table app_private.assistant_daily_budget enable row level security;
alter table app_private.assistant_attempts enable row level security;
alter table app_private.assistant_provider_slot enable row level security;
revoke all on app_private.assistant_daily_budget, app_private.assistant_attempts,
  app_private.assistant_provider_slot from public, anon, authenticated, service_role;

create function public.begin_assistant_turn(
  p_owner uuid, p_chat uuid, p_new boolean, p_user_message uuid, p_attempt uuid,
  p_text text, p_chat_limit integer, p_message_limit integer, p_daily_limit integer,
  p_context_limit integer, p_global_limit integer, p_token_limit integer,
  p_token_reservation integer
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_slot app_private.assistant_provider_slot;
  v_attempt app_private.assistant_attempts;
  v_result jsonb;
  v_day date := (now() at time zone 'Europe/Moscow')::date;
begin
  if p_daily_limit is null or p_daily_limit not between 1 and 100
    or p_global_limit is null or p_global_limit not between 1 and 100
    or p_token_limit is null or p_token_limit not between 1 and 3100000
    or p_token_reservation is null or p_token_reservation not between 1 and 3100000
  then raise exception 'invalid_request'; end if;

  select * into strict v_slot from app_private.assistant_provider_slot
    where id = 1 for update;

  select * into v_attempt from app_private.assistant_attempts
    where owner_id = p_owner and attempt_id = p_attempt;
  if found and (v_attempt.chat_id is distinct from p_chat
    or v_attempt.user_message_id is distinct from p_user_message) then
    raise exception 'invalid_request';
  end if;

  -- Reuse existing ownership, chat limits, history and per-owner atomic accounting.
  v_result := public.begin_chat_turn(
    p_owner, p_chat, p_new, p_user_message, p_attempt, p_text,
    p_chat_limit, p_message_limit, p_daily_limit, p_context_limit
  );
  if not (v_result->>'run')::boolean then return v_result; end if;
  if v_attempt.attempt_id is not null then raise exception 'invalid_request'; end if;
  if v_slot.valid_until > clock_timestamp() then raise exception 'queue_full'; end if;
  if p_token_reservation > p_token_limit then raise exception 'server_quota_exceeded'; end if;

  insert into app_private.assistant_daily_budget as budget (day, attempts, reserved_tokens)
    values (v_day, 1, p_token_reservation)
    on conflict (day) do update set
      attempts = budget.attempts + 1,
      reserved_tokens = budget.reserved_tokens + excluded.reserved_tokens
    where budget.attempts < p_global_limit
      and budget.reserved_tokens <= p_token_limit - excluded.reserved_tokens;
  if not found then raise exception 'server_quota_exceeded'; end if;

  insert into app_private.assistant_attempts (owner_id, attempt_id, chat_id, user_message_id)
    values (p_owner, p_attempt, p_chat, p_user_message);
  update app_private.assistant_provider_slot set
    owner_id = p_owner, attempt_id = p_attempt,
    valid_until = clock_timestamp() + interval '3 minutes'
    where id = 1;
  return v_result;
end;
$$;

create function public.finish_assistant_turn(
  p_owner uuid, p_chat uuid, p_answer uuid, p_attempt uuid, p_status text,
  p_text text, p_metadata jsonb
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from app_private.assistant_provider_slot where id = 1 for update;
  if not public.finish_chat_turn_with_metadata(
    p_owner, p_chat, p_answer, p_attempt, p_status, p_text, p_metadata
  ) then return false; end if;
  update app_private.assistant_provider_slot
    set owner_id = null, attempt_id = null, valid_until = null
    where id = 1 and owner_id = p_owner and attempt_id = p_attempt;
  return true;
end;
$$;

create function public.get_assistant_quota(p_owner uuid, p_daily_limit integer)
returns integer
language sql stable security definer set search_path = ''
as $$
  select greatest(0, p_daily_limit - coalesce((
    select attempts from app_private.chat_generation_quota
      where owner_id = p_owner and day = (now() at time zone 'Europe/Moscow')::date
  ), 0));
$$;

revoke execute on function public.begin_chat_turn(uuid, uuid, boolean, uuid, uuid, text, integer, integer, integer, integer)
  from service_role;
revoke execute on function public.finish_chat_turn(uuid, uuid, uuid, uuid, text, text)
  from service_role;
revoke execute on function public.finish_chat_turn_with_metadata(uuid, uuid, uuid, uuid, text, text, jsonb)
  from service_role;

revoke all on function public.begin_assistant_turn(uuid, uuid, boolean, uuid, uuid, text, integer, integer, integer, integer, integer, integer, integer),
  public.finish_assistant_turn(uuid, uuid, uuid, uuid, text, text, jsonb),
  public.get_assistant_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.begin_assistant_turn(uuid, uuid, boolean, uuid, uuid, text, integer, integer, integer, integer, integer, integer, integer),
  public.finish_assistant_turn(uuid, uuid, uuid, uuid, text, text, jsonb),
  public.get_assistant_quota(uuid, integer) to service_role;

commit;

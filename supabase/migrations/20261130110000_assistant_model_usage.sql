begin;

create table app_private.assistant_model_usage (
  owner_id uuid not null,
  attempt_id uuid not null,
  day date not null,
  provider text not null check (provider ~ '^[a-z0-9][a-z0-9_-]{0,39}$'),
  model text not null check (model ~ '^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,95}$'),
  reserved_tokens integer not null check (reserved_tokens between 1 and 3100000),
  actual_tokens integer check (actual_tokens between 1 and 3100000),
  primary key (owner_id, attempt_id),
  foreign key (owner_id, attempt_id)
    references app_private.assistant_attempts(owner_id, attempt_id) on delete cascade
);
create index assistant_model_usage_daily
  on app_private.assistant_model_usage (provider, model, day);

alter table app_private.assistant_model_usage enable row level security;
revoke all on app_private.assistant_model_usage from public, anon, authenticated, service_role;

create function public.begin_assistant_model(
  p_owner uuid, p_attempt uuid, p_provider text, p_model text,
  p_reservation integer, p_token_limit integer
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_day date;
  v_used bigint;
begin
  if p_reservation is null or p_reservation not between 1 and 3100000
    or p_token_limit is null or p_token_limit not between 1 and 3100000 then
    raise exception 'invalid_request';
  end if;

  perform 1 from app_private.assistant_provider_slot
    where id = 1 and owner_id = p_owner and attempt_id = p_attempt
      and valid_until > clock_timestamp() for update;
  if not found then raise exception 'invalid_request'; end if;

  select (m.generation_started_at at time zone 'Europe/Moscow')::date into v_day
  from app_private.assistant_attempts a
  join public.chat_messages m on m.chat_id = a.chat_id
    and m.reply_to = a.user_message_id and m.attempt_id = a.attempt_id
  where a.owner_id = p_owner and a.attempt_id = p_attempt and m.status = 'pending';
  if v_day is null then raise exception 'invalid_request'; end if;

  if exists (select 1 from app_private.assistant_model_usage
    where owner_id = p_owner and attempt_id = p_attempt) then return false; end if;

  select coalesce(sum(coalesce(actual_tokens, reserved_tokens)), 0) into v_used
    from app_private.assistant_model_usage
    where provider = p_provider and model = p_model and day = v_day;
  if v_used + p_reservation > p_token_limit then raise exception 'model_quota_exceeded'; end if;

  insert into app_private.assistant_model_usage
    (owner_id, attempt_id, day, provider, model, reserved_tokens)
    values (p_owner, p_attempt, v_day, p_provider, p_model, p_reservation)
    on conflict (owner_id, attempt_id) do nothing;
  return found;
end;
$$;

create function public.finish_assistant_turn_with_usage(
  p_owner uuid, p_chat uuid, p_answer uuid, p_attempt uuid, p_status text,
  p_text text, p_metadata jsonb, p_actual_tokens integer
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_day date;
  v_reserved integer;
begin
  if not public.finish_assistant_turn(
    p_owner, p_chat, p_answer, p_attempt, p_status, p_text, p_metadata
  ) then return false; end if;

  if p_actual_tokens between 1 and 3100000 then
    update app_private.assistant_model_usage set actual_tokens = p_actual_tokens
      where owner_id = p_owner and attempt_id = p_attempt and actual_tokens is null
      returning day, reserved_tokens into v_day, v_reserved;
    if v_reserved < p_actual_tokens then
      update app_private.assistant_daily_budget
        set reserved_tokens = reserved_tokens + p_actual_tokens - v_reserved
        where day = v_day;
    end if;
  end if;
  return true;
end;
$$;

revoke all on function public.begin_assistant_model(uuid, uuid, text, text, integer, integer),
  public.finish_assistant_turn_with_usage(uuid, uuid, uuid, uuid, text, text, jsonb, integer)
  from public, anon, authenticated;
grant execute on function public.begin_assistant_model(uuid, uuid, text, text, integer, integer),
  public.finish_assistant_turn_with_usage(uuid, uuid, uuid, uuid, text, text, jsonb, integer)
  to service_role;

commit;

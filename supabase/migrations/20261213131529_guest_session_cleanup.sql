alter table app_private.guest_demo_settings
  add column cleanup_enabled boolean not null default false;

-- Charged model tokens must still count after the account that used them is gone.
create table app_private.guest_model_usage_rollup (
  day date not null,
  provider text not null,
  model text not null,
  tokens bigint not null check (tokens > 0),
  primary key (day, provider, model)
);
alter table app_private.guest_model_usage_rollup enable row level security;
revoke all on app_private.guest_model_usage_rollup from public, anon, authenticated, service_role;

create function app_private.cleanup_expired_guests(p_batch integer)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  cutoff timestamptz := statement_timestamp() - interval '24 hours';
  usage_day date := (statement_timestamp() at time zone 'Europe/Moscow')::date;
  guest_ids uuid[];
  leased_owner uuid;
  removed integer;
begin
  if p_batch is null or p_batch not between 1 and 200 then
    raise exception 'invalid_cleanup_batch';
  end if;
  if not exists (select 1 from app_private.guest_demo_settings where singleton and cleanup_enabled) then
    return 0;
  end if;

  -- Same ordering as begin/finish of AI turns. A concurrent batch or an
  -- accounting transaction holding this lock can be left to the next run.
  select case when valid_until > clock_timestamp() then owner_id end into leased_owner
    from app_private.assistant_provider_slot where id = 1 for update skip locked;
  if not found then return 0; end if;
  delete from app_private.guest_model_usage_rollup where day < usage_day - 1;

  select array(select u.id from auth.users as u
    where u.is_anonymous is true
      and nullif(u.email, '') is null and nullif(u.phone, '') is null
      and u.created_at <= cutoff and u.id is distinct from leased_owner
    order by u.created_at, u.id limit p_batch for update skip locked)
    into guest_ids;
  if cardinality(guest_ids) = 0 then return 0; end if;

  insert into app_private.guest_model_usage_rollup as rollup (day, provider, model, tokens)
    select day, provider, model, sum(coalesce(actual_tokens, reserved_tokens))
    from app_private.assistant_model_usage
    where owner_id = any(guest_ids) and day >= usage_day - 1
    group by day, provider, model
    on conflict (day, provider, model) do update set tokens = rollup.tokens + excluded.tokens;

  -- The Auth and application foreign keys cascade, including sessions,
  -- refresh tokens, profile, tasks, history, notifications and keyed accounting.
  delete from auth.users where id = any(guest_ids);
  get diagnostics removed = row_count;
  update app_private.assistant_provider_slot set owner_id = null, attempt_id = null, valid_until = null
    where id = 1 and owner_id = any(guest_ids);
  return removed;
end;
$$;
revoke all on function app_private.cleanup_expired_guests(integer) from public, anon, authenticated, service_role;

create or replace function public.begin_assistant_model(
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

  if exists (select 1 from auth.users as u where u.id = p_owner
      and to_jsonb(u)->'is_anonymous' = 'true'::jsonb) then
    perform public.get_guest_assistant_quota(p_owner);
  end if;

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
  v_used := v_used + coalesce((select tokens from app_private.guest_model_usage_rollup
    where day = v_day and provider = p_provider and model = p_model), 0);
  if v_used + p_reservation > p_token_limit then raise exception 'model_quota_exceeded'; end if;

  insert into app_private.assistant_model_usage
    (owner_id, attempt_id, day, provider, model, reserved_tokens)
    values (p_owner, p_attempt, v_day, p_provider, p_model, p_reservation)
    on conflict (owner_id, attempt_id) do nothing;
  return found;
end;
$$;

create or replace function public.guest_session_active()
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.request_is_guest() and exists (
    select 1 from app_private.guest_demos as d
    join app_private.guest_demo_settings as s on s.singleton and s.enabled
    join auth.users as u on u.id = d.owner_id
    where d.owner_id = auth.uid() and d.workspace_ready
      and to_jsonb(u)->'is_anonymous' = 'true'::jsonb
      and d.expires_at > statement_timestamp()
      and (to_jsonb(u)->>'created_at')::timestamptz > statement_timestamp() - interval '24 hours'
  )
$$;

create or replace function public.get_guest_assistant_quota(p_owner uuid)
returns integer language plpgsql volatile security definer set search_path = ''
as $$
declare remaining integer;
begin
  select 20 - d.ai_requests into remaining from app_private.guest_demos as d
    join app_private.guest_demo_settings as s on s.singleton and s.enabled
    join auth.users as u on u.id = d.owner_id and to_jsonb(u)->'is_anonymous' = 'true'::jsonb
    where d.owner_id = p_owner and d.workspace_ready and d.expires_at > clock_timestamp()
      and (to_jsonb(u)->>'created_at')::timestamptz > clock_timestamp() - interval '24 hours';
  if not found then raise exception 'guest_session_unavailable'; end if;
  return remaining;
end;
$$;

create or replace function app_private.charge_guest_ai_attempt()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from auth.users as u where u.id = new.owner_id
      and to_jsonb(u)->'is_anonymous' = 'true'::jsonb
  ) then return new; end if;
  perform public.get_guest_assistant_quota(new.owner_id);
  update app_private.guest_demos as d set ai_requests = d.ai_requests + 1
    where d.owner_id = new.owner_id and d.workspace_ready
      and d.expires_at > clock_timestamp() and d.ai_requests < 20;
  if not found then
    perform public.get_guest_assistant_quota(new.owner_id);
    raise exception 'guest_quota_exceeded';
  end if;
  return new;
end;
$$;

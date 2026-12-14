begin;

create function app_private.finalize_assistant_attempt(
  p_owner uuid, p_chat uuid, p_answer uuid, p_attempt uuid, p_status text,
  p_text text, p_metadata jsonb, p_actual_tokens integer
) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_saved boolean;
  v_deleted boolean;
  v_day date;
  v_reserved integer;
begin
  if p_answer is null or p_status is null or p_status not in ('completed', 'interrupted', 'error') then
    return false;
  end if;
  perform 1 from app_private.assistant_provider_slot where id = 1 for update;
  if not exists (
    select 1 from app_private.assistant_attempts
      where owner_id = p_owner and attempt_id = p_attempt and chat_id = p_chat
  ) then return false; end if;

  v_saved := public.finish_chat_turn_with_metadata(
    p_owner, p_chat, p_answer, p_attempt, p_status, p_text, p_metadata
  );
  v_deleted := not v_saved and not exists (select 1 from public.chats where id = p_chat);
  -- Deleting a conversation cascades its messages, but the quota attempt
  -- survives. A stale completion must never clear a successor's lease.
  update app_private.assistant_provider_slot
    set owner_id = null, attempt_id = null, valid_until = null
    where id = 1 and owner_id = p_owner and attempt_id = p_attempt
      and (v_saved or v_deleted);

  if (v_saved or v_deleted) and p_actual_tokens between 1 and 3100000 then
    update app_private.assistant_model_usage set actual_tokens = p_actual_tokens
      where owner_id = p_owner and attempt_id = p_attempt and actual_tokens is null
      returning day, reserved_tokens into v_day, v_reserved;
    if v_reserved < p_actual_tokens then
      update app_private.assistant_daily_budget
        set reserved_tokens = reserved_tokens + p_actual_tokens - v_reserved where day = v_day;
    end if;
  end if;
  return v_saved;
end;
$$;

revoke all on function app_private.finalize_assistant_attempt(uuid, uuid, uuid, uuid, text, text, jsonb, integer)
  from public, anon, authenticated, service_role;

create or replace function public.finish_assistant_turn(
  p_owner uuid, p_chat uuid, p_answer uuid, p_attempt uuid, p_status text,
  p_text text, p_metadata jsonb
) returns boolean
language sql security definer set search_path = ''
as $$
  select app_private.finalize_assistant_attempt(
    p_owner, p_chat, p_answer, p_attempt, p_status, p_text, p_metadata, null
  );
$$;

create or replace function public.finish_assistant_turn_with_usage(
  p_owner uuid, p_chat uuid, p_answer uuid, p_attempt uuid, p_status text,
  p_text text, p_metadata jsonb, p_actual_tokens integer
) returns boolean
language sql security definer set search_path = ''
as $$
  select app_private.finalize_assistant_attempt(
    p_owner, p_chat, p_answer, p_attempt, p_status, p_text, p_metadata, p_actual_tokens
  );
$$;

commit;

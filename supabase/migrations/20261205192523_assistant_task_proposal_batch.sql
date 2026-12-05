begin;

-- A proposal and its result live on the assistant message. Locking that row
-- serializes decisions across processes and keeps the task write atomic with history.
create function public.decide_assistant_task_action_v2(
  p_owner uuid, p_chat uuid, p_answer uuid, p_action uuid, p_decision text, p_revised_after jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_metadata jsonb;
  v_path text[] := array['taskAction'];
  v_action jsonb;
  v_kind text;
  v_state text;
  v_after jsonb;
  v_task uuid;
  v_task_row public.tasks;
  v_recorded uuid;
begin
  perform 1 from public.chats where id = p_chat and owner_id = p_owner for update;
  if not found then raise exception 'chat_not_found'; end if;
  select assistant_metadata into v_metadata from public.chat_messages
  where chat_id = p_chat and id = p_answer and role = 'assistant' and status = 'completed'
  for update;

  if jsonb_typeof(v_metadata -> 'taskActions') = 'array' then
    select array['taskActions', (ordinality - 1)::text] into v_path
    from jsonb_array_elements(v_metadata -> 'taskActions') with ordinality
    where value ->> 'id' = p_action::text;
  end if;
  v_action := v_metadata #> v_path;
  if v_action is null or v_action->>'id' is distinct from p_action::text then
    raise exception 'chat_not_found';
  end if;
  v_kind := v_action->>'kind';
  if p_decision is null or
    (p_decision <> 'cancel' and p_decision is distinct from
      case when v_kind = 'delete_task' then 'confirm_delete' else 'confirm' end)
  then
    raise exception 'invalid_request';
  end if;

  -- Repeated submissions return the first recorded result.
  if v_action->>'state' is distinct from 'awaiting_confirmation' then
    return v_metadata;
  end if;
  if (v_action->>'expiresAt')::timestamptz <= pg_catalog.clock_timestamp() then
    v_state := 'expired';
  elsif p_decision = 'cancel' then
    v_state := 'cancelled';
  else
    begin
      v_after := v_action -> 'after';
      if p_revised_after is not null then
        if p_decision <> 'confirm' or v_kind not in ('create_task', 'update_task')
          or v_action->>'editable' is distinct from 'true'
          or jsonb_typeof(p_revised_after) <> 'object'
          or (p_revised_after - array['title','dueAt','priority']) <> '{}'::jsonb
          or jsonb_typeof(p_revised_after->'title') is distinct from 'string'
          or coalesce(char_length(btrim(p_revised_after->>'title')), 0) not between 1 and 240
          or coalesce(jsonb_typeof(p_revised_after->'dueAt'),'') not in ('null','string')
          or coalesce(p_revised_after->>'priority','') not in ('low','normal','high')
        then
          raise exception 'invalid_request';
        end if;
        v_after := v_after || p_revised_after;
      end if;
      if v_kind = 'create_task' then
        insert into public.tasks(owner_id, title, due_at, priority)
          values(p_owner, v_after->>'title', (v_after->>'dueAt')::timestamptz, v_after->>'priority')
          returning id into v_recorded;
        v_state := 'completed';
      elsif v_kind in ('update_task', 'complete_task', 'delete_task') then
        v_task := (v_action->>'taskId')::uuid;
        select * into v_task_row from public.tasks
          where id = v_task and owner_id = p_owner for update;
        if not found or v_task_row.updated_at is distinct from (v_action->>'expectedVersion')::timestamptz
          or (v_action->>'expiresAt')::timestamptz <= pg_catalog.clock_timestamp() then
          v_state := 'expired';
        elsif v_kind = 'delete_task' then
          delete from public.tasks where id = v_task and owner_id = p_owner;
          v_state := case when found then 'completed' else 'expired' end;
        else
          update public.tasks set
            title = v_after->>'title',
            due_at = (v_after->>'dueAt')::timestamptz,
            priority = v_after->>'priority',
            status = case when v_kind = 'complete_task' then 'completed'::public.task_status else v_task_row.status end
          where id = v_task and owner_id = p_owner
          returning id into v_recorded;
          v_state := case when found then 'completed' else 'expired' end;
        end if;
      else
        v_state := 'failed';
      end if;
    exception when data_exception or integrity_constraint_violation then
      v_state := 'failed';
    end;
  end if;

  if v_state = 'completed' and p_revised_after is not null then
    v_metadata := pg_catalog.jsonb_set(v_metadata, v_path || 'after'::text, v_after);
  end if;
  v_metadata := pg_catalog.jsonb_set(v_metadata, v_path || 'state'::text, pg_catalog.to_jsonb(v_state));
  if v_state = 'completed' then
    v_metadata := pg_catalog.jsonb_set(
      v_metadata, '{context,taskIds}',
      case when v_path[1] = 'taskActions' then
        case when v_recorded is null then coalesce(v_metadata #> '{context,taskIds}', '[]'::jsonb)
          else coalesce(v_metadata #> '{context,taskIds}', '[]'::jsonb) || pg_catalog.jsonb_build_array(v_recorded) end
        when v_recorded is null then '[]'::jsonb else pg_catalog.jsonb_build_array(v_recorded) end
    );
  end if;
  update public.chat_messages set assistant_metadata = v_metadata
    where id = p_answer and chat_id = p_chat;
  return v_metadata;
end;
$$;

revoke all on function public.decide_assistant_task_action_v2(uuid,uuid,uuid,uuid,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.decide_assistant_task_action_v2(uuid,uuid,uuid,uuid,text,jsonb)
  to service_role;

-- Regeneration reuses a message row. Action confirmations must retain their
-- idempotency record and cannot be replaced by regenerating the old message.
create or replace function app_private.keep_assistant_task_action() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status = 'pending' and old.assistant_metadata ?| array['taskAction','taskActions'] then
    raise exception 'invalid_request';
  end if;
  return new;
end;
$$;

-- Keep the existing RPC for older assistant servers.
create or replace function public.decide_assistant_task_action(
  p_owner uuid, p_chat uuid, p_answer uuid, p_action uuid, p_decision text
) returns jsonb
language sql security definer set search_path = ''
as $update$
  select public.decide_assistant_task_action_v2(p_owner,p_chat,p_answer,p_action,p_decision,null::jsonb);
$update$;

commit;

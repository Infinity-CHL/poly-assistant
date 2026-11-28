begin;

alter table public.chat_messages add column assistant_metadata jsonb
  constraint assistant_metadata_shape check (
    assistant_metadata is null or (
      role = 'assistant' and status = 'completed'
      and jsonb_typeof(assistant_metadata) = 'object'
      and octet_length(assistant_metadata::text) <= 40000
    )
  );

grant select (assistant_metadata) on public.chat_messages to authenticated;

create function public.finish_chat_turn_with_metadata(
  p_owner uuid, p_chat uuid, p_answer uuid, p_attempt uuid, p_status text, p_text text, p_metadata jsonb
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.finish_chat_turn(p_owner, p_chat, p_answer, p_attempt, p_status, p_text) then
    return false;
  end if;

  update public.chat_messages
    set assistant_metadata = case when p_status = 'completed' then p_metadata end
    where id = p_answer and chat_id = p_chat and attempt_id = p_attempt;
  return true;
end;
$$;

-- A repeat reuses the answer row. Clear old metadata as soon as its status resets.
create function app_private.clear_assistant_metadata() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status <> 'completed' then new.assistant_metadata := null; end if;
  return new;
end;
$$;

create trigger chat_messages_clear_assistant_metadata
before update of status on public.chat_messages
for each row execute function app_private.clear_assistant_metadata();

revoke all on function public.finish_chat_turn_with_metadata(uuid,uuid,uuid,uuid,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.finish_chat_turn_with_metadata(uuid,uuid,uuid,uuid,text,text,jsonb)
  to service_role;
commit;

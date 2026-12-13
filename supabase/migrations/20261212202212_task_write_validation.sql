-- Validate new values without rewriting legacy tasks or changing ownership.
create function public.validate_task_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.title is distinct from old.title then
    if new.title !~ U&'[^[:space:][:cntrl:]\00a0\00ad\034f\061c\115f\1160\1680\17b4\17b5\180b-\180f\2000-\200f\2028-\202f\205f-\206f\3000\3164\fe00-\fe0f\feff\ffa0\fff0-\fff8\+01bca0-\+01bca3\+01d173-\+01d17a\+0e0000-\+0e0fff]' then
      raise exception using errcode = '23514', message = 'task_title_required';
    end if;
  end if;
  if tg_op = 'INSERT' or new.due_at is distinct from old.due_at then
    if new.due_at is not null and (not pg_catalog.isfinite(new.due_at) or new.due_at <= pg_catalog.statement_timestamp()) then
      raise exception using errcode = '23514', message = 'task_deadline_past';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.validate_task_write() from public, anon, authenticated;

create trigger tasks_validate_write
before insert or update of title, due_at on public.tasks
for each row execute function public.validate_task_write();

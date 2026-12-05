create table app_private.staff_assignment_log (
  id uuid primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  curator_id uuid references public.profiles(id) on delete set null,
  group_id uuid references public.academic_groups(id) on delete set null,
  assigned boolean not null,
  created_at timestamptz not null default now()
);
create index staff_assignment_log_recent on app_private.staff_assignment_log(created_at desc, id);
alter table app_private.staff_assignment_log enable row level security;
revoke all on app_private.staff_assignment_log from public, anon, authenticated, service_role;

create function public.set_curator_assignment(
  p_request uuid, p_curator uuid, p_group uuid, p_assigned boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  saved app_private.staff_assignment_log;
begin
  perform 1 from app_private.staff_roles where profile_id = actor and role = 'admin' for share;
  if not found then
    raise exception 'admin_access_required' using errcode = '42501';
  end if;
  if p_request is null or p_curator is null or p_group is null or p_assigned is null or p_curator = actor then
    raise exception 'invalid_curator_assignment' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request::text, 317));
  select * into saved from app_private.staff_assignment_log where id = p_request;
  if found then
    if (saved.actor_id, saved.curator_id, saved.group_id, saved.assigned)
       is distinct from (actor, p_curator, p_group, p_assigned) then
      raise exception 'invalid_curator_assignment' using errcode = '22023';
    end if;
    return;
  end if;

  perform 1 from public.profiles where id = p_curator for update;
  if not found or exists (select 1 from app_private.staff_roles where profile_id = p_curator and role = 'admin')
    or not exists (select 1 from public.academic_groups where id = p_group
                   and code not like 'DEMO-%' and code not like 'FIXTURE-%') then
    raise exception 'invalid_curator_assignment' using errcode = '22023';
  end if;

  if p_assigned then
    insert into app_private.staff_roles(profile_id, role) values (p_curator, 'curator')
      on conflict (profile_id) do nothing;
    insert into app_private.curator_groups(curator_id, group_id) values (p_curator, p_group)
      on conflict (curator_id, group_id) do nothing;
  else
    delete from app_private.curator_groups where curator_id = p_curator and group_id = p_group;
  end if;

  insert into app_private.staff_assignment_log(id, actor_id, curator_id, group_id, assigned)
    values (p_request, actor, p_curator, p_group, p_assigned);
end;
$$;

create function public.get_admin_curator_assignments(p_curator uuid)
returns table(id uuid, code text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from app_private.staff_roles where profile_id = auth.uid() and role = 'admin') then
    raise exception 'admin_access_required' using errcode = '42501';
  end if;
  return query select g.id, g.code
    from app_private.curator_groups a join public.academic_groups g on g.id = a.group_id
    where a.curator_id = p_curator and g.code not like 'DEMO-%' and g.code not like 'FIXTURE-%'
    order by g.code limit 200;
end;
$$;

create function public.get_admin_assignment_log()
returns table(id uuid, curator text, group_code text, assigned boolean, happened_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from app_private.staff_roles where profile_id = auth.uid() and role = 'admin') then
    raise exception 'admin_access_required' using errcode = '42501';
  end if;
  return query
    select l.id, p.display_name, g.code, l.assigned, l.created_at
    from app_private.staff_assignment_log l
    left join public.profiles p on p.id = l.curator_id
    left join public.academic_groups g on g.id = l.group_id
    order by l.created_at desc, l.id limit 30;
end;
$$;

revoke all on function public.set_curator_assignment(uuid, uuid, uuid, boolean),
  public.get_admin_curator_assignments(uuid), public.get_admin_assignment_log()
from public, anon, authenticated, service_role;
grant execute on function public.set_curator_assignment(uuid, uuid, uuid, boolean),
  public.get_admin_curator_assignments(uuid), public.get_admin_assignment_log()
to authenticated;

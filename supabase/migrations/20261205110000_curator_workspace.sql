create table app_private.curator_groups (
  curator_id uuid not null references app_private.staff_roles(profile_id) on delete cascade,
  group_id uuid not null references public.academic_groups(id) on delete cascade,
  primary key (curator_id, group_id)
);

alter table app_private.curator_groups enable row level security;
revoke all on app_private.curator_groups from public, anon, authenticated, service_role;

create function public.get_curator_groups()
returns table (id uuid, code text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from app_private.staff_roles
    where profile_id = auth.uid() and role = 'curator'
  ) then
    raise exception 'curator_access_required' using errcode = '42501';
  end if;

  return query
    select g.id, g.code
    from app_private.curator_groups a
    join public.academic_groups g on g.id = a.group_id
    where a.curator_id = auth.uid() and g.code not like 'DEMO-%' and g.code not like 'FIXTURE-%'
    order by g.code limit 200;
end;
$$;

create function public.get_curator_group_day(p_group uuid, p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from app_private.staff_roles r
    join app_private.curator_groups a on a.curator_id = r.profile_id
    join public.academic_groups g on g.id = a.group_id
    where r.profile_id = auth.uid() and r.role = 'curator' and a.group_id = p_group
      and g.code not like 'DEMO-%' and g.code not like 'FIXTURE-%'
  ) then
    raise exception 'curator_access_required' using errcode = '42501';
  end if;

  if p_day is null or p_day not between date '2020-01-01' and date '2100-12-31' then
    raise exception 'invalid_schedule_day' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'rosterSize', (select count(*) from public.profiles where group_id = p_group),
    'students', coalesce((
      select jsonb_agg(student.display_name order by student.display_name nulls last, student.id)
      from (
        select id, display_name from public.profiles where group_id = p_group
        order by display_name nulls last, id limit 150
      ) student
    ), '[]'::jsonb),
    'covered', exists (
      select 1 from public.schedule_sync_scopes s join public.data_sources d on d.id = s.data_source_id
      where s.group_id = p_group and not d.is_demo and p_day >= s.period_start and p_day < s.period_end
    ),
    'lessons', coalesce((
      select jsonb_agg(to_jsonb(lesson) order by lesson.starts_at, lesson.id)
      from (
        select id, subject_name, starts_at, ends_at, lesson_type, status, location_label
        from public.schedule_calendar
        where group_id = p_group
          and starts_at >= (p_day::timestamp at time zone 'Europe/Moscow')
          and starts_at < ((p_day + 1)::timestamp at time zone 'Europe/Moscow')
        order by starts_at, id limit 100
      ) lesson
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_curator_groups(), public.get_curator_group_day(uuid, date)
from public, anon, authenticated, service_role;
grant execute on function public.get_curator_groups(), public.get_curator_group_day(uuid, date)
to authenticated;

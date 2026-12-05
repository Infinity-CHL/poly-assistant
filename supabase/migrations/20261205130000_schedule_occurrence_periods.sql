alter table public.schedule_scope_lessons
  add column source_period_from text generated always as (payload #>> '{sourcePeriod,from}') stored,
  add column source_period_through text generated always as (payload #>> '{sourcePeriod,through}') stored;

grant select (source_period_from, source_period_through)
on public.schedule_scope_lessons to authenticated;

create or replace view public.schedule_calendar with (security_invoker = true) as
select
  lesson.id, lesson.group_id, lesson.subject_id, subject.name as subject_name,
  lesson.starts_at, lesson.ends_at, lesson.status, lesson.audience, lesson.lesson_type,
  lesson.location_label, lesson.teacher_name, lesson.room_id,
  lesson.source_url, lesson.synced_at,
  coalesce(
    lower(replace(lesson.lesson_type, 'ё', 'е')) in ('экзамен', 'зачет', 'диф. зачет'), false
  ) or exists (
    select 1
    from public.schedule_scope_lessons as member
    join public.schedule_sync_scopes as scope on scope.id = member.scope_id
    where member.lesson_id = lesson.id and scope.mode = 'session'
  ) as in_session,
  array(
    select link.subgroup_id from public.schedule_lesson_subgroups as link
    where link.lesson_id = lesson.id order by link.subgroup_id
  ) as subgroup_ids,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', teacher.id, 'name', teacher.name)
                     order by teacher.name, teacher.id)
    from public.schedule_lesson_teachers as link
    join public.teachers as teacher on teacher.id = link.teacher_id
    where link.lesson_id = lesson.id
  ), '[]'::jsonb) as teachers,
  coalesce((
    select jsonb_agg(jsonb_build_object('kind', place.kind, 'label', place.label, 'roomId', place.room_id)
                     order by place.position)
    from public.schedule_lesson_rooms as place where place.lesson_id = lesson.id
  ), '[]'::jsonb) as locations,
  coalesce((
    select jsonb_agg(distinct jsonb_build_object(
      'from', member.source_period_from, 'through', member.source_period_through
    ))
    from public.schedule_scope_lessons as member
    join public.schedule_sync_scopes as scope on scope.id = member.scope_id
    where member.lesson_id = lesson.id and scope.grid_shape = 'weekly'
      and member.source_period_from is not null and member.source_period_through is not null
  ), '[]'::jsonb) as source_periods
from public.schedule_lessons as lesson
join public.subjects as subject on subject.id = lesson.subject_id
join public.data_sources as source on source.id = lesson.data_source_id
where not source.is_demo and lesson.published_at <= now() and lesson.status <> 'withdrawn';

alter table public.schedule_lessons
  add column lesson_type text check (char_length(btrim(lesson_type)) between 1 and 120);

create table public.teachers (
  id uuid primary key default gen_random_uuid(),
  data_source_id uuid not null references public.data_sources(id),
  external_id text not null check (char_length(btrim(external_id)) between 1 and 80),
  name text not null check (char_length(btrim(name)) between 1 and 240),
  unique (data_source_id, external_id),
  unique (id, data_source_id)
);

create table public.schedule_lesson_teachers (
  lesson_id uuid not null,
  data_source_id uuid not null,
  group_id uuid not null,
  teacher_id uuid not null,
  primary key (lesson_id, teacher_id),
  foreign key (lesson_id, data_source_id, group_id)
    references public.schedule_lessons (id, data_source_id, group_id) on delete cascade,
  foreign key (teacher_id, data_source_id)
    references public.teachers (id, data_source_id)
);

create index schedule_lesson_teachers_teacher_idx
on public.schedule_lesson_teachers (teacher_id, data_source_id);

create table public.schedule_lesson_rooms (
  lesson_id uuid not null references public.schedule_lessons(id) on delete cascade,
  position integer not null check (position >= 0),
  room_id uuid references public.rooms(id),
  kind text not null check (kind in ('room', 'online', 'other')),
  label text not null check (char_length(btrim(label)) between 1 and 240),
  primary key (lesson_id, position),
  check (room_id is null or kind = 'room')
);

create index schedule_lesson_rooms_room_idx on public.schedule_lesson_rooms (room_id)
where room_id is not null;

create table public.schedule_sync_scopes (
  id uuid primary key default gen_random_uuid(),
  data_source_id uuid not null references public.data_sources(id),
  group_id uuid not null references public.academic_groups(id),
  mode text not null check (mode in ('regular', 'session')),
  grid_shape text not null check (grid_shape in ('weekly', 'dated')),
  bell_profile smallint not null check (bell_profile between 0 and 2),
  period_start date not null,
  period_end date not null,
  last_started_at timestamptz not null,
  last_synced_at timestamptz not null,
  last_changed_at timestamptz not null,
  occurrence_count integer not null check (occurrence_count > 0),
  unique (data_source_id, group_id, mode, period_start, period_end),
  unique (id, data_source_id, group_id),
  check (period_end > period_start),
  check (last_changed_at <= last_synced_at and last_started_at <= last_synced_at)
);

create index schedule_sync_scopes_group_freshness_idx
on public.schedule_sync_scopes (group_id, mode, last_synced_at desc);

create table public.schedule_scope_lessons (
  scope_id uuid not null,
  lesson_id uuid not null,
  data_source_id uuid not null,
  group_id uuid not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  primary key (scope_id, lesson_id),
  foreign key (scope_id, data_source_id, group_id)
    references public.schedule_sync_scopes (id, data_source_id, group_id) on delete cascade,
  foreign key (lesson_id, data_source_id, group_id)
    references public.schedule_lessons (id, data_source_id, group_id)
);

create index schedule_scope_lessons_lesson_idx on public.schedule_scope_lessons (lesson_id);

alter table public.teachers enable row level security;
alter table public.schedule_lesson_teachers enable row level security;
alter table public.schedule_lesson_rooms enable row level security;
alter table public.schedule_sync_scopes enable row level security;
alter table public.schedule_scope_lessons enable row level security;

revoke all on public.teachers, public.schedule_lesson_teachers, public.schedule_lesson_rooms,
  public.schedule_sync_scopes, public.schedule_scope_lessons
from public, anon, authenticated, service_role;

grant select, insert, update, delete on
  public.teachers, public.schedule_lesson_teachers, public.schedule_lesson_rooms,
  public.schedule_sync_scopes, public.schedule_scope_lessons
to service_role;

grant select (id, name) on public.teachers to authenticated;
grant select (lesson_id, teacher_id) on public.schedule_lesson_teachers to authenticated;
grant select on public.schedule_lesson_rooms, public.schedule_sync_scopes to authenticated;
grant select (scope_id, lesson_id) on public.schedule_scope_lessons to authenticated;

create policy readable_lesson_teacher on public.schedule_lesson_teachers
for select to authenticated using (
  exists (select 1 from public.schedule_lessons where id = lesson_id)
);

create policy readable_teacher on public.teachers
for select to authenticated using (
  exists (select 1 from public.schedule_lesson_teachers where teacher_id = id)
);

create policy readable_lesson_room on public.schedule_lesson_rooms
for select to authenticated using (
  exists (select 1 from public.schedule_lessons where id = lesson_id)
);

create policy official_schedule_scope on public.schedule_sync_scopes
for select to authenticated using (
  exists (select 1 from public.data_sources where id = data_source_id and not is_demo)
);

create policy readable_scope_lesson on public.schedule_scope_lessons
for select to authenticated using (
  exists (select 1 from public.schedule_lessons where id = lesson_id)
  and exists (select 1 from public.schedule_sync_scopes where id = scope_id)
);

create view public.schedule_calendar with (security_invoker = true) as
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
  ), '[]'::jsonb) as locations
from public.schedule_lessons as lesson
join public.subjects as subject on subject.id = lesson.subject_id
join public.data_sources as source on source.id = lesson.data_source_id
where not source.is_demo and lesson.published_at <= now() and lesson.status <> 'withdrawn';

revoke all on public.schedule_calendar from public, anon, authenticated, service_role;
grant select on public.schedule_calendar to authenticated, service_role;


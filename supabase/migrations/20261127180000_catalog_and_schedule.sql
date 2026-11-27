create schema app_private;
revoke all on schema app_private from public, anon, authenticated;

create function app_private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.statement_timestamp();
  return new;
end;
$$;

revoke all on function app_private.set_updated_at() from public, anon, authenticated;

create type public.schedule_source_type as enum ('university_schedule', 'demo_seed');
create type public.lesson_status as enum ('scheduled', 'cancelled', 'withdrawn');
create type public.lesson_audience as enum ('group', 'subgroups', 'unknown');
create type public.sync_outcome as enum ('succeeded', 'failed');
create type public.lesson_change_kind as enum (
  'changed', 'rescheduled', 'cancelled', 'source_missing', 'restored'
);

create table public.academic_groups (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(btrim(code)) between 1 and 40)
);

create table public.academic_subgroups (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.academic_groups(id),
  code text not null check (char_length(btrim(code)) between 1 and 40),
  unique (group_id, code),
  unique (id, group_id)
);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 240)
);

create table public.buildings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(btrim(code)) between 1 and 40),
  name text not null check (char_length(btrim(name)) between 1 and 240),
  address text not null check (char_length(btrim(address)) between 1 and 500),
  latitude double precision,
  longitude double precision,
  check (
    (latitude is null and longitude is null)
    or (latitude is not null and longitude is not null
        and latitude between -90 and 90 and longitude between -180 and 180)
  )
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.buildings(id),
  code text not null check (char_length(btrim(code)) between 1 and 80),
  floor smallint,
  unique (building_id, code)
);

create table public.document_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(btrim(name)) between 1 and 240)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.document_categories(id),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(btrim(title)) between 1 and 240),
  content text not null check (char_length(btrim(content)) between 1 and 30000),
  source_url text check (source_url like 'https://%'),
  published_at timestamptz,
  updated_at timestamptz not null default now()
);

create index documents_category_id_idx on public.documents (category_id);

create trigger documents_set_updated_at
before update on public.documents
for each row execute function app_private.set_updated_at();

create table public.data_sources (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(btrim(code)) between 1 and 80),
  name text not null check (char_length(btrim(name)) between 1 and 240),
  source_type public.schedule_source_type not null,
  is_demo boolean generated always as (source_type = 'demo_seed') stored not null,
  source_url text check (source_url like 'https://%')
);

create table public.schedule_lessons (
  id uuid primary key default gen_random_uuid(),
  data_source_id uuid not null references public.data_sources(id),
  group_id uuid not null references public.academic_groups(id),
  subject_id uuid not null references public.subjects(id),
  room_id uuid references public.rooms(id),
  location_label text,
  teacher_name text,
  external_id text check (char_length(btrim(external_id)) > 0),
  external_id_scope text check (char_length(btrim(external_id_scope)) > 0),
  source_fingerprint text check (char_length(btrim(source_fingerprint)) > 0),
  source_url text check (source_url like 'https://%'),
  synced_at timestamptz,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  audience public.lesson_audience not null default 'unknown',
  status public.lesson_status not null default 'scheduled',
  published_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (id, group_id, audience),
  unique (id, data_source_id, group_id),
  check (ends_at > starts_at),
  check ((external_id is null) = (external_id_scope is null)),
  check (published_at is null or external_id is not null or source_fingerprint is not null)
);

create unique index schedule_lessons_external_id_idx
on public.schedule_lessons (data_source_id, external_id_scope, external_id)
where external_id is not null;

create unique index schedule_lessons_source_fingerprint_idx
on public.schedule_lessons (data_source_id, group_id, source_fingerprint)
where external_id is null and source_fingerprint is not null;

create index schedule_lessons_group_starts_at_idx on public.schedule_lessons (group_id, starts_at);
create index schedule_lessons_subject_id_idx on public.schedule_lessons (subject_id);
create index schedule_lessons_room_id_idx on public.schedule_lessons (room_id)
where room_id is not null;

create trigger schedule_lessons_set_updated_at
before update on public.schedule_lessons
for each row execute function app_private.set_updated_at();

create table public.schedule_lesson_subgroups (
  lesson_id uuid not null,
  group_id uuid not null,
  subgroup_id uuid not null,
  audience public.lesson_audience not null default 'subgroups' check (audience = 'subgroups'),
  primary key (lesson_id, subgroup_id),
  foreign key (lesson_id, group_id, audience)
    references public.schedule_lessons (id, group_id, audience) on delete cascade
    deferrable initially deferred,
  foreign key (subgroup_id, group_id) references public.academic_subgroups (id, group_id)
);

create index schedule_lesson_subgroups_subgroup_id_idx
on public.schedule_lesson_subgroups (subgroup_id);

create table public.sync_logs (
  id uuid primary key default gen_random_uuid(),
  data_source_id uuid not null references public.data_sources(id),
  group_id uuid not null references public.academic_groups(id),
  scope_key text not null check (char_length(btrim(scope_key)) between 1 and 240),
  period_start date not null,
  period_end date not null,
  started_at timestamptz not null,
  finished_at timestamptz not null,
  outcome public.sync_outcome not null,
  received_count integer not null default 0 check (received_count >= 0),
  inserted_count integer not null default 0 check (inserted_count >= 0),
  updated_count integer not null default 0 check (updated_count >= 0),
  error_code text check (char_length(btrim(error_code)) between 1 and 120),
  unique (id, data_source_id, group_id),
  check (period_end > period_start),
  check (finished_at >= started_at),
  check ((outcome = 'failed') = (error_code is not null)),
  check (outcome = 'succeeded' or (inserted_count = 0 and updated_count = 0))
);

create index sync_logs_scope_success_idx
on public.sync_logs (data_source_id, group_id, scope_key, period_start, period_end, finished_at desc)
where outcome = 'succeeded';

create index sync_logs_group_id_idx on public.sync_logs (group_id);

create table public.schedule_lesson_changes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null,
  sync_log_id uuid not null,
  data_source_id uuid not null,
  group_id uuid not null,
  kind public.lesson_change_kind not null,
  previous_values jsonb not null check (jsonb_typeof(previous_values) = 'object'),
  new_values jsonb not null check (jsonb_typeof(new_values) = 'object'),
  changed_at timestamptz not null default now(),
  foreign key (lesson_id, data_source_id, group_id)
    references public.schedule_lessons (id, data_source_id, group_id),
  foreign key (sync_log_id, data_source_id, group_id)
    references public.sync_logs (id, data_source_id, group_id),
  unique (sync_log_id, lesson_id, kind)
);

create index schedule_lesson_changes_lesson_idx
on public.schedule_lesson_changes (lesson_id, changed_at desc);

alter table public.academic_groups enable row level security;
alter table public.academic_subgroups enable row level security;
alter table public.subjects enable row level security;
alter table public.buildings enable row level security;
alter table public.rooms enable row level security;
alter table public.document_categories enable row level security;
alter table public.documents enable row level security;
alter table public.data_sources enable row level security;
alter table public.schedule_lessons enable row level security;
alter table public.schedule_lesson_subgroups enable row level security;
alter table public.sync_logs enable row level security;
alter table public.schedule_lesson_changes enable row level security;

revoke all on
  public.academic_groups, public.academic_subgroups, public.subjects,
  public.buildings, public.rooms, public.document_categories, public.documents,
  public.data_sources, public.schedule_lessons, public.schedule_lesson_subgroups,
  public.sync_logs, public.schedule_lesson_changes
from public, anon, authenticated, service_role;

grant select, insert, update, delete on
  public.academic_groups, public.academic_subgroups, public.subjects,
  public.buildings, public.rooms, public.document_categories, public.documents,
  public.data_sources, public.schedule_lessons, public.schedule_lesson_subgroups,
  public.sync_logs, public.schedule_lesson_changes
to service_role;

grant select on public.buildings, public.rooms, public.document_categories, public.documents
to anon, authenticated;

grant select on
  public.academic_groups, public.academic_subgroups, public.subjects,
  public.data_sources, public.schedule_lessons, public.schedule_lesson_subgroups
to authenticated;

create policy buildings_read on public.buildings for select to anon, authenticated using (true);
create policy rooms_read on public.rooms for select to anon, authenticated using (true);
create policy document_categories_read on public.document_categories
for select to anon, authenticated using (true);
create policy documents_published_read on public.documents
for select to anon, authenticated using (published_at <= now());

create policy groups_read on public.academic_groups for select to authenticated using (true);
create policy subgroups_read on public.academic_subgroups for select to authenticated using (true);
create policy subjects_read on public.subjects for select to authenticated using (true);
create policy data_sources_read on public.data_sources for select to authenticated using (true);

create policy schedule_published_read on public.schedule_lessons
for select to authenticated using (published_at <= now() and status <> 'withdrawn');

create policy schedule_published_subgroups_read on public.schedule_lesson_subgroups
for select to authenticated using (
  exists (select 1 from public.schedule_lessons as lesson where lesson.id = lesson_id)
);

create view public.official_schedule
with (security_invoker = true) as
select
  lesson.id, lesson.group_id, lesson.subject_id, lesson.room_id, lesson.location_label,
  lesson.teacher_name, lesson.starts_at, lesson.ends_at, lesson.audience, lesson.status,
  lesson.source_url, lesson.synced_at, source.source_type, source.is_demo
from public.schedule_lessons as lesson
join public.data_sources as source on source.id = lesson.data_source_id
where not source.is_demo and lesson.published_at <= now() and lesson.status <> 'withdrawn';

create view public.demo_schedule
with (security_invoker = true) as
select
  lesson.id, lesson.group_id, lesson.subject_id, lesson.room_id, lesson.location_label,
  lesson.teacher_name, lesson.starts_at, lesson.ends_at, lesson.audience, lesson.status,
  lesson.source_url, lesson.synced_at, source.source_type, source.is_demo
from public.schedule_lessons as lesson
join public.data_sources as source on source.id = lesson.data_source_id
where source.is_demo and lesson.published_at <= now() and lesson.status <> 'withdrawn';

revoke all on public.official_schedule, public.demo_schedule
from public, anon, authenticated, service_role;
grant select on public.official_schedule, public.demo_schedule to authenticated, service_role;

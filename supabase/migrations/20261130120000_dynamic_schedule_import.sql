begin;

create table app_private.schedule_import_jobs (
  group_id uuid primary key references public.academic_groups(id),
  lease_id uuid,
  lease_until timestamptz,
  next_attempt_at timestamptz not null,
  results jsonb not null default '{}'::jsonb check (jsonb_typeof(results) = 'object'),
  check ((lease_id is null) = (lease_until is null))
);

alter table app_private.schedule_import_jobs enable row level security;
revoke all on app_private.schedule_import_jobs from public, anon, authenticated;

-- The existing server importer uses a dedicated PostgreSQL connection.
grant usage on schema app_private to service_role;
grant select, insert, update on app_private.schedule_import_jobs to service_role;

commit;

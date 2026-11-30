begin;

alter table app_private.schedule_import_jobs
  add column regular_attempt_at timestamptz,
  add column session_attempt_at timestamptz;

commit;

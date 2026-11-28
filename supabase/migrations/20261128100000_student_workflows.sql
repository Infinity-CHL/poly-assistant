alter table public.tasks
  add column priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high'));

grant insert (priority), update (priority) on public.tasks to authenticated;

alter table public.notifications add column dedupe_key text;
alter table public.notifications add constraint notifications_owner_event_unique unique (owner_id, dedupe_key);

create function public.refresh_student_notifications()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  student_id uuid := auth.uid();
  wall_clock timestamptz := statement_timestamp();
  inserted_count integer;
begin
  if student_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;

  with task_events as (
    select
      'task:' || task.id || ':' || extract(epoch from task.due_at)::text || ':' ||
        case when task.due_at <= wall_clock then 'late' else 'soon' end as event_key,
      case when task.due_at <= wall_clock then 'Задача просрочена'
        else 'Приближается дедлайн' end as event_title,
      task.title || ' · ' || to_char(task.due_at at time zone 'Europe/Moscow', 'DD.MM.YYYY HH24:MI') || ' (МСК)' as event_body
    from public.tasks as task
    where task.owner_id = student_id
      and task.status = 'pending'
      and task.due_at <= wall_clock + interval '24 hours'
      and task.due_at >= wall_clock - interval '30 days'
  ), schedule_events as (
    select
      'lesson:' || event.id as event_key,
      case event.kind when 'cancelled' then 'Занятие отменено'
        when 'rescheduled' then 'Занятие перенесено'
        when 'restored' then 'Занятие восстановлено'
        else 'Занятие изменилось' end as event_title,
      subject.name || ' · ' || to_char(lesson.starts_at at time zone 'Europe/Moscow', 'DD.MM.YYYY HH24:MI') || ' (МСК)' as event_body
    from public.profiles as profile
    join public.schedule_lesson_changes as event on event.group_id = profile.group_id
    join public.sync_logs as run on run.id = event.sync_log_id and run.outcome = 'succeeded'
    join public.data_sources as source on source.id = event.data_source_id
    join public.schedule_lessons as lesson on lesson.id = event.lesson_id
    join public.subjects as subject on subject.id = lesson.subject_id
    where profile.id = student_id
      and source.source_type = 'university_schedule'
      and not source.is_demo
      and lesson.published_at <= wall_clock
      and event.kind in ('changed', 'rescheduled', 'cancelled', 'restored')
      and event.changed_at >= wall_clock - interval '7 days'
      and (lesson.audience <> 'subgroups' or exists (
        select 1 from public.schedule_lesson_subgroups as membership
        where membership.lesson_id = lesson.id and membership.subgroup_id = profile.subgroup_id
      ))
  )
  insert into public.notifications (owner_id, dedupe_key, title, body)
  select student_id, event_key, event_title, event_body from task_events
  union all
  select student_id, event_key, event_title, event_body from schedule_events
  on conflict (owner_id, dedupe_key) do nothing;

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

revoke all on function public.refresh_student_notifications() from public, anon, authenticated, service_role;
grant execute on function public.refresh_student_notifications() to authenticated;

alter table app_private.guest_demos
  add column workspace_ready boolean not null default false,
  add column ai_requests smallint not null default 0 check (ai_requests between 0 and 20);

create function public.guest_session_active()
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.request_is_guest() and exists (
    select 1 from app_private.guest_demos as d
    join app_private.guest_demo_settings as s on s.singleton and s.enabled
    where d.owner_id = auth.uid() and d.workspace_ready and d.expires_at > statement_timestamp()
  )
$$;
revoke all on function public.guest_session_active() from public, anon, authenticated, service_role;
grant execute on function public.guest_session_active() to authenticated;

create or replace function public.enforce_guest_api_boundary()
returns void language plpgsql stable set search_path = ''
as $$
declare
  path text := current_setting('request.path', true);
  method text := current_setting('request.method', true);
begin
  if not public.request_is_guest() then return; end if;
  if path = '/rpc/initialize_guest_demo' and method = 'POST' then return; end if;
  if not public.guest_session_active() then
    raise exception using errcode = '42501', message = 'guest_expired';
  end if;
  if method in ('GET', 'HEAD') and path in (
    '/profiles', '/academic_groups', '/academic_subgroups', '/schedule_calendar', '/schedule_sync_scopes',
    '/buildings', '/rooms', '/knowledge_documents', '/notifications', '/app_releases',
    '/app_release_reads', '/tasks', '/chats', '/chat_messages'
  ) then return; end if;
  if (path = '/tasks' and method in ('POST', 'PATCH', 'DELETE'))
    or (path = '/chats' and method in ('PATCH', 'DELETE'))
    or (path = '/notifications' and method = 'PATCH')
    or (path in ('/app_release_reads', '/rpc/refresh_student_notifications') and method = 'POST')
  then return; end if;
  raise exception using errcode = '42501', message = 'guest_api_forbidden';
end;
$$;

do $$
declare name text;
begin
  foreach name in array array['tasks', 'chats', 'notifications', 'app_release_reads', 'buildings', 'rooms',
    'knowledge_sources', 'documents', 'document_categories', 'app_releases',
    'subjects', 'schedule_lesson_subgroups', 'schedule_lesson_teachers', 'schedule_lesson_rooms',
    'teachers', 'schedule_scope_lessons']
  loop
    execute format('alter policy registered_accounts_only on public.%I using
      (not (select public.request_is_guest()) or (select public.guest_session_active())) with check
      (not (select public.request_is_guest()) or (select public.guest_session_active()))', name);
  end loop;
end;
$$;

alter policy registered_accounts_only on public.profiles
  using (not (select public.request_is_guest()) or (select public.guest_session_active()))
  with check (
    not (select public.request_is_guest())
    and group_id is distinct from '7e21ed94-6223-492c-accc-79f15fdfa1e1'
  );
alter policy registered_accounts_only on public.chat_messages
  using (not (select public.request_is_guest()) or (select public.guest_session_active()))
  with check (not (select public.request_is_guest()));

-- The shared schedule is synthetic. The data source stays excluded from university
-- imports and student readers. Its IDs are reserved by this migration.
insert into public.academic_groups (id, code) values ('7e21ed94-6223-492c-accc-79f15fdfa1e1', 'DEMO-01');
insert into public.data_sources (id, code, name, source_type)
values ('7e21ed94-6223-492c-accc-79f15fdfa1e2', 'guest-demo', 'Демонстрационное расписание', 'demo_seed');

alter policy registered_accounts_only on public.academic_groups using (
  case when (select public.request_is_guest()) then
    (select public.guest_session_active()) and id = '7e21ed94-6223-492c-accc-79f15fdfa1e1'
  else id <> '7e21ed94-6223-492c-accc-79f15fdfa1e1' end
);
alter policy registered_accounts_only on public.academic_subgroups using (
  not (select public.request_is_guest()) or (
    (select public.guest_session_active()) and group_id = '7e21ed94-6223-492c-accc-79f15fdfa1e1'
  )
);
alter policy registered_accounts_only on public.data_sources using (
  not (select public.request_is_guest()) or (
    (select public.guest_session_active()) and id = '7e21ed94-6223-492c-accc-79f15fdfa1e2'
  )
);
alter policy registered_accounts_only on public.schedule_lessons using (
  not (select public.request_is_guest()) or (
    (select public.guest_session_active()) and data_source_id = '7e21ed94-6223-492c-accc-79f15fdfa1e2'
  )
);
alter policy registered_accounts_only on public.schedule_sync_scopes using (
  not (select public.request_is_guest()) or (
    (select public.guest_session_active()) and data_source_id = '7e21ed94-6223-492c-accc-79f15fdfa1e2'
  )
);
create policy guest_demo_lessons on public.schedule_lessons for select to authenticated using (
  (select public.guest_session_active()) and data_source_id = '7e21ed94-6223-492c-accc-79f15fdfa1e2'
  and published_at <= now() and status <> 'withdrawn'
);
create policy guest_demo_coverage on public.schedule_sync_scopes for select to authenticated using (
  (select public.guest_session_active()) and data_source_id = '7e21ed94-6223-492c-accc-79f15fdfa1e2'
);

alter function public.initialize_guest_demo() set schema app_private;
alter function app_private.initialize_guest_demo() rename to prepare_guest_snapshot;
revoke all on function app_private.prepare_guest_snapshot() from authenticated;

create function public.initialize_guest_demo()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  demo jsonb := app_private.prepare_guest_snapshot();
  guest_id uuid := auth.uid();
  demo_group constant uuid := '7e21ed94-6223-492c-accc-79f15fdfa1e1';
  demo_source constant uuid := '7e21ed94-6223-492c-accc-79f15fdfa1e2';
  demo_day date := (demo->>'date')::date;
  -- Cover the current week plus the next one, including any day this guest visits.
  week_start date := demo_day - (extract(isodow from demo_day)::int - 1);
begin
  -- The initializer already holds the Auth user row lock for this transaction.
  update app_private.guest_demos set workspace_ready = true
    where owner_id = guest_id and not workspace_ready;
  if not found then return demo; end if;

  insert into public.profiles (id, display_name, group_id)
    values (guest_id, 'Демо Студент', demo_group);
  insert into public.tasks (owner_id, title, due_at, priority)
    select guest_id, item->>'ru',
      ((item->>'dueOn')::date + time '18:00') at time zone 'Europe/Moscow',
      'normal'
    from jsonb_array_elements(demo->'tasks') as item;

  insert into public.subjects (name)
    select distinct item->>'ru' from jsonb_array_elements(demo->'lessons') as item
    on conflict (name) do nothing;
  insert into public.schedule_lessons (
    data_source_id, group_id, subject_id, starts_at, ends_at, lesson_type,
    location_label, audience, source_fingerprint, published_at, synced_at
  )
    select demo_source, demo_group, subject.id,
      ((week_start + days.offset_day) + (item->>'starts')::time) at time zone 'Europe/Moscow',
      ((week_start + days.offset_day) + (item->>'ends')::time) at time zone 'Europe/Moscow',
      case when days.offset_day = 12 then 'Зачёт' else 'Практическое занятие' end,
      item->>'room', 'group',
      'guest:' || (week_start + days.offset_day)::text || ':' || (item->>'starts'), now(), now()
    from generate_series(0, 13) as days(offset_day)
    cross join jsonb_array_elements(demo->'lessons') as item
    join public.subjects as subject on subject.name = item->>'ru'
    where days.offset_day % 7 <> 6
    on conflict do nothing;
  insert into public.schedule_sync_scopes (
    data_source_id, group_id, mode, grid_shape, bell_profile, period_start, period_end,
    last_started_at, last_synced_at, last_changed_at, occurrence_count
  ) values (demo_source, demo_group, 'regular', 'dated', 0, week_start, week_start + 14, now(), now(), now(), 24),
    (demo_source, demo_group, 'session', 'dated', 0, week_start, week_start + 14, now(), now(), now(), 2)
    on conflict do nothing;
  return demo;
end;
$$;
revoke all on function public.initialize_guest_demo() from public, anon, authenticated, service_role;
grant execute on function public.initialize_guest_demo() to authenticated;

-- Charge only newly persisted assistant attempts. The same transaction also
-- accounts for the shared provider slot, request budget and reserved tokens.
create function app_private.charge_guest_ai_attempt()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from auth.users as u where u.id = new.owner_id
      and to_jsonb(u)->'is_anonymous' = 'true'::jsonb
  ) then return new; end if;
  update app_private.guest_demos as d set ai_requests = d.ai_requests + 1
    where d.owner_id = new.owner_id and d.workspace_ready
      and d.expires_at > clock_timestamp() and d.ai_requests < 20
      and exists (select 1 from app_private.guest_demo_settings where singleton and enabled);
  if not found then
    perform public.get_guest_assistant_quota(new.owner_id);
    raise exception 'guest_quota_exceeded';
  end if;
  return new;
end;
$$;
revoke all on function app_private.charge_guest_ai_attempt() from public, anon, authenticated, service_role;

create function public.get_guest_assistant_quota(p_owner uuid)
returns integer language plpgsql stable security definer set search_path = ''
as $$
declare remaining integer;
begin
  select 20 - d.ai_requests into remaining from app_private.guest_demos as d
    join app_private.guest_demo_settings as s on s.singleton and s.enabled
    join auth.users as u on u.id = d.owner_id and to_jsonb(u)->'is_anonymous' = 'true'::jsonb
    where d.owner_id = p_owner and d.workspace_ready and d.expires_at > statement_timestamp();
  if not found then raise exception 'guest_session_unavailable'; end if;
  return remaining;
end;
$$;
revoke all on function public.get_guest_assistant_quota(uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_guest_assistant_quota(uuid) to service_role;
create trigger charge_guest_ai_attempt before insert on app_private.assistant_attempts
  for each row execute function app_private.charge_guest_ai_attempt();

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
where (not source.is_demo or (source.code = 'guest-demo' and public.request_is_guest())) and lesson.published_at <= now() and lesson.status <> 'withdrawn';

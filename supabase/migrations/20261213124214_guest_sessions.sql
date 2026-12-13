create table app_private.guest_demo_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into app_private.guest_demo_settings default values;

create table app_private.guest_demos (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  snapshot jsonb not null
);
alter table app_private.guest_demo_settings enable row level security;
alter table app_private.guest_demos enable row level security;
revoke all on app_private.guest_demo_settings, app_private.guest_demos
from public, anon, authenticated, service_role;

create function public.request_is_guest()
returns boolean language sql stable set search_path = ''
as $$
  select coalesce(
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'is_anonymous') = 'true'::jsonb,
    false
  )
$$;
revoke all on function public.request_is_guest() from public;
grant execute on function public.request_is_guest() to anon, authenticated, service_role;

-- A separate Supabase Auth storage key in the browser is for UX only.
-- JWT enforcement here is independent of route, client and guessed table names.
create function public.enforce_guest_api_boundary()
returns void language plpgsql stable set search_path = ''
as $$
begin
  if public.request_is_guest() and (
    current_setting('request.method', true) is distinct from 'POST' or
    current_setting('request.path', true) is distinct from '/rpc/initialize_guest_demo'
  ) then
    raise exception using errcode = '42501', message = 'guest_api_forbidden';
  end if;
end;
$$;
revoke all on function public.enforce_guest_api_boundary() from public;
grant execute on function public.enforce_guest_api_boundary() to anon, authenticated, service_role;

do $$
begin
  if exists (
    select 1 from pg_catalog.pg_db_role_setting settings
    cross join lateral unnest(settings.setconfig) as entry(value)
    where settings.setrole in (0, (select oid from pg_catalog.pg_roles where rolname = 'authenticator'))
      and settings.setdatabase in (0, (select oid from pg_catalog.pg_database where datname = current_database()))
      and entry.value like 'pgrst.db_pre_request=%'
      and entry.value <> 'pgrst.db_pre_request=public.enforce_guest_api_boundary'
  ) then
    raise exception 'An existing PostgREST pre-request hook must be composed with the guest boundary';
  end if;
end;
$$;
alter role authenticator set pgrst.db_pre_request = 'public.enforce_guest_api_boundary';
notify pgrst, 'reload config';
notify pgrst, 'reload schema';

-- Storage does not run the PostgREST pre-request hook. Apply policies to the
-- application's RLS tables and the object relation behind profile avatars.
do $$
declare relation record;
begin
  for relation in
    select n.nspname, c.relname
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where c.relrowsecurity and c.relkind in ('r', 'p')
      and (n.nspname = 'public' or (n.nspname = 'storage' and c.relname = 'objects'))
  loop
    execute format(
      'create policy registered_accounts_only on %I.%I as restrictive for all to authenticated using (not (select public.request_is_guest())) with check (not (select public.request_is_guest()))',
      relation.nspname, relation.relname
    );
  end loop;
end;
$$;

-- Keep guest accounts out of the student profile workflow.
create or replace function app_private.create_profile()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (to_jsonb(new) -> 'is_anonymous') is distinct from 'true'::jsonb then
    insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

-- Guest-to-registered conversion is out of scope. In particular, a refreshed
-- token must never turn an expired guest into a regular student.
create function app_private.prevent_guest_conversion()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if to_jsonb(old) -> 'is_anonymous' = 'true'::jsonb and (
    to_jsonb(new) -> 'is_anonymous' is distinct from 'true'::jsonb or
    to_jsonb(new) ->> 'email' is distinct from to_jsonb(old) ->> 'email' or
    to_jsonb(new) ->> 'phone' is distinct from to_jsonb(old) ->> 'phone'
  ) then
    raise exception using errcode = '42501', message = 'guest_conversion_forbidden';
  end if;
  return new;
end;
$$;
revoke all on function app_private.prevent_guest_conversion() from public, anon, authenticated;
create trigger auth_users_prevent_guest_conversion
before update on auth.users for each row execute function app_private.prevent_guest_conversion();

create function public.initialize_guest_demo()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  guest_id uuid := auth.uid();
  started_at timestamptz;
  expires_at timestamptz;
  demo_day date;
  result jsonb;
begin
  if guest_id is null or not public.request_is_guest() then
    raise exception using errcode = '42501', message = 'guest_account_required';
  end if;
  if not exists (select 1 from app_private.guest_demo_settings where singleton and enabled) then
    raise exception using errcode = '42501', message = 'guest_disabled';
  end if;
  select u.created_at into started_at from auth.users u
  where u.id = guest_id and u.is_anonymous for update;
  if started_at is null then
    raise exception using errcode = '42501', message = 'guest_account_required';
  end if;
  expires_at := started_at + interval '24 hours';
  if clock_timestamp() >= expires_at then
    raise exception using errcode = '42501', message = 'guest_expired';
  end if;
  select d.snapshot into result from app_private.guest_demos d where d.owner_id = guest_id;
  if result is not null then return result; end if;

  demo_day := (started_at at time zone 'Europe/Moscow')::date;
  result := jsonb_build_object(
    'guestId', guest_id, 'expiresAt', expires_at, 'group', 'DEMO-01', 'date', demo_day,
    'lessons', jsonb_build_array(
      jsonb_build_object('starts', '10:40', 'ends', '12:10', 'room', 'Д-101', 'ru', 'Основы программирования', 'en', 'Introduction to programming'),
      jsonb_build_object('starts', '12:20', 'ends', '13:50', 'room', 'Д-204', 'ru', 'Дискретная математика', 'en', 'Discrete mathematics')
    ),
    'tasks', jsonb_build_array(
      jsonb_build_object('dueOn', demo_day + 1, 'ru', 'Подготовить отчёт по лабораторной', 'en', 'Prepare a lab report'),
      jsonb_build_object('dueOn', demo_day + 3, 'ru', 'Решить задачи по графам', 'en', 'Solve graph problems')
    )
  );
  insert into app_private.guest_demos (owner_id, expires_at, snapshot)
  values (guest_id, expires_at, result);
  return result;
end;
$$;
revoke all on function public.initialize_guest_demo() from public, anon, authenticated, service_role;
grant execute on function public.initialize_guest_demo() to authenticated;

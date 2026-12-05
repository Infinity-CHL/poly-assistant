create table app_private.achievement_editions (
  id text primary key,
  edition_size integer not null check (edition_size > 0),
  enrollment_open boolean not null default false
);

insert into app_private.achievement_editions (id, edition_size)
values ('poly-pioneer-2026', 100);

create table app_private.achievement_exclusions (
  edition_id text not null references app_private.achievement_editions (id),
  owner_id uuid not null references auth.users (id) on delete cascade,
  primary key (edition_id, owner_id)
);

create table public.achievement_awards (
  edition_id text not null references app_private.achievement_editions (id),
  serial integer not null check (serial > 0),
  owner_id uuid references auth.users (id) on delete set null,
  awarded_at timestamptz not null default now(),
  primary key (edition_id, serial),
  unique (owner_id, edition_id)
);

alter table app_private.achievement_editions enable row level security;
alter table app_private.achievement_exclusions enable row level security;
alter table public.achievement_awards enable row level security;

revoke all on app_private.achievement_editions, app_private.achievement_exclusions,
  public.achievement_awards from public, anon, authenticated, service_role;
grant select on public.achievement_awards to authenticated;
create policy achievement_awards_owner on public.achievement_awards
for select to authenticated using (owner_id = (select auth.uid()));

-- Run only through the database operator role. The locked edition row serializes all
-- issuers, including initial backfill. Deleted accounts never recycle a serial.
create function app_private.issue_poly_pioneer()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  edition constant text := 'poly-pioneer-2026';
  capacity integer;
  last_serial integer;
  issued integer;
begin
  select edition_size into capacity from app_private.achievement_editions
    where id = edition and enrollment_open for update;
  if not found then return 0; end if;

  select coalesce(max(serial), 0) into last_serial from public.achievement_awards
    where edition_id = edition;
  if last_serial >= capacity then return 0; end if;

  with candidates as (
    select u.id, u.created_at
    from auth.users u
    join public.profiles p on p.id = u.id
    where u.email_confirmed_at is not null
      and u.email is not null
      and not (public.hook_validate_new_account(
        jsonb_build_object('user', jsonb_build_object('email', u.email))
      ) ? 'error')
      and not coalesce(u.is_anonymous, false)
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and p.group_id is not null
      and app_private.normalize_profile_name(p.display_name) is not null
      and not exists (
        select 1 from app_private.achievement_exclusions e
        where e.edition_id = edition and e.owner_id = u.id
      )
      and not exists (
        select 1 from public.achievement_awards a
        where a.edition_id = edition and a.owner_id = u.id
      )
    order by u.created_at, u.id
    limit capacity - last_serial
  )
  insert into public.achievement_awards (edition_id, serial, owner_id)
  select edition, last_serial + (row_number() over (order by created_at, id))::integer, id
  from candidates;
  get diagnostics issued = row_count;
  return issued;
end;
$$;
revoke all on function app_private.issue_poly_pioneer()
from public, anon, authenticated, service_role;

create function app_private.pioneer_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from app_private.staff_roles where profile_id = (select auth.uid()) and role = 'admin'
  ) then
    raise exception 'admin_access_required' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object('issued', count(a.serial), 'capacity', e.edition_size)
    from app_private.achievement_editions e
    left join public.achievement_awards a on a.edition_id = e.id
    where e.id = 'poly-pioneer-2026'
    group by e.edition_size
  );
end;
$$;
revoke all on function app_private.pioneer_stats() from public, anon, authenticated, service_role;
grant usage on schema app_private to authenticated;
grant execute on function app_private.pioneer_stats() to authenticated;

create function public.get_pioneer_stats()
returns jsonb
language sql
stable
set search_path = ''
as $$ select app_private.pioneer_stats() $$;
revoke all on function public.get_pioneer_stats() from public, anon, authenticated, service_role;
grant execute on function public.get_pioneer_stats() to authenticated;

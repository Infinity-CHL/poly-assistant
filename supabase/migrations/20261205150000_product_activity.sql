create table app_private.product_activity (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  surface text not null check (surface in ('home', 'schedule', 'tasks', 'documents')),
  primary key (profile_id, day, surface)
);
create index product_activity_day_idx on app_private.product_activity(day);
alter table app_private.product_activity enable row level security;
revoke all on app_private.product_activity from public, anon, authenticated, service_role;

create function public.record_product_activity(p_surface text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (now() at time zone 'Europe/Moscow')::date;
begin
  if auth.uid() is null then raise exception 'account_required' using errcode = '42501'; end if;
  if p_surface is null or p_surface not in ('home', 'schedule', 'tasks', 'documents') then
    raise exception 'invalid_product_surface' using errcode = '22023';
  end if;
  delete from app_private.product_activity where day < today - 29;
  insert into app_private.product_activity(profile_id, day, surface)
  values (auth.uid(), today, p_surface) on conflict do nothing;
end;
$$;

create table app_private.assistant_api_timing (
  day date primary key,
  samples bigint not null check (samples > 0),
  total_ms bigint not null check (total_ms >= 0)
);
alter table app_private.assistant_api_timing enable row level security;
revoke all on app_private.assistant_api_timing from public, anon, authenticated, service_role;

create function public.record_assistant_api_timing(p_ms integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare today date := (now() at time zone 'Europe/Moscow')::date;
begin
  if p_ms is null or p_ms not between 0 and 300000 then
    raise exception 'invalid_assistant_timing' using errcode = '22023';
  end if;
  delete from app_private.assistant_api_timing where day < today - 29;
  insert into app_private.assistant_api_timing values (today, 1, p_ms)
  on conflict (day) do update set
    samples = assistant_api_timing.samples + 1,
    total_ms = assistant_api_timing.total_ms + excluded.total_ms;
  return true;
end;
$$;
revoke all on function public.record_assistant_api_timing(integer) from public, anon, authenticated, service_role;
grant execute on function public.record_assistant_api_timing(integer) to service_role;

create function public.get_admin_product_metrics()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare today date := (now() at time zone 'Europe/Moscow')::date;
begin
  if not exists (select 1 from app_private.staff_roles where profile_id = auth.uid() and role = 'admin') then
    raise exception 'admin_access_required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'registered', (select count(*) from public.profiles),
    'registrations', coalesce((
      select jsonb_agg(to_jsonb(d) order by d.day)
      from (
        select (created_at at time zone 'Europe/Moscow')::date as day, count(*) as count
        from public.profiles
        where created_at >= ((today - 29)::timestamp at time zone 'Europe/Moscow')
        group by 1
      ) d
    ), '[]'::jsonb),
    'dailyActive', (select count(distinct profile_id) from app_private.product_activity where day = today),
    'weeklyActive', (select count(distinct profile_id) from app_private.product_activity where day between today - 6 and today),
    'monthlyActive', (select count(distinct profile_id) from app_private.product_activity where day between today - 29 and today),
    'activeGroups', (select count(distinct p.group_id)
      from app_private.product_activity a join public.profiles p on p.id = a.profile_id
      where a.day between today - 29 and today),
    'scheduleUsers', (select count(distinct profile_id) from app_private.product_activity where day between today - 29 and today and surface = 'schedule'),
    'taskUsers', (select count(distinct profile_id) from app_private.product_activity where day between today - 29 and today and surface = 'tasks'),
    'documentUsers', (select count(distinct profile_id) from app_private.product_activity where day between today - 29 and today and surface = 'documents'),
    'apiAverageMs', (select round(sum(total_ms) / nullif(sum(samples),0)) from app_private.assistant_api_timing where day between today - 29 and today),
    'aiAttempts', (select coalesce(sum(attempts),0) from app_private.assistant_daily_budget where day between today - 29 and today),
    'aiAnswers', (select count(*) from public.chat_messages where role = 'assistant'
                  and generation_started_at >= ((today - 29)::timestamp at time zone 'Europe/Moscow')
                  and status in ('completed','error','interrupted')),
    'aiCompleted', (select count(*) from public.chat_messages where role = 'assistant' and status = 'completed'
                    and generation_started_at >= ((today - 29)::timestamp at time zone 'Europe/Moscow')),
    'aiErrors', (select count(*) from public.chat_messages where role = 'assistant' and status = 'error'
                 and generation_started_at >= ((today - 29)::timestamp at time zone 'Europe/Moscow'))
  );
end;
$$;

revoke all on function public.record_product_activity(text), public.get_admin_product_metrics()
from public, anon, authenticated, service_role;
grant execute on function public.record_product_activity(text), public.get_admin_product_metrics() to authenticated;

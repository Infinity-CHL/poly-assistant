create table app_private.staff_roles (
  profile_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null check (role in ('curator', 'admin'))
);

alter table app_private.staff_roles enable row level security;
revoke all on app_private.staff_roles from public, anon, authenticated, service_role;

create function public.get_admin_dashboard(p_query text, p_role text, p_page integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
  search text := lower(btrim(p_query));
begin
  if not exists (
    select 1 from app_private.staff_roles
    where profile_id = auth.uid() and role = 'admin'
  ) then
    raise exception 'admin_access_required' using errcode = '42501';
  end if;

  if search is null or char_length(search) > 80
    or p_role is null or p_role not in ('all', 'student', 'curator', 'admin')
    or p_page is null or p_page not between 0 and 199
  then
    raise exception 'invalid_admin_filter' using errcode = '22023';
  end if;

  with matches as (
    select p.id, p.display_name, g.code as group_code, coalesce(r.role, 'student') as role
    from public.profiles p
    left join public.academic_groups g on g.id = p.group_id
    left join app_private.staff_roles r on r.profile_id = p.id
    where ((p_role = 'all') or coalesce(r.role, 'student') = p_role)
      and (search = '' or strpos(lower(coalesce(p.display_name, '')), search) > 0
        or strpos(lower(coalesce(g.code, '')), search) > 0)
    order by p.display_name nulls last, p.id
    offset p_page * 20 limit 21
  )
  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'groups', (select count(*) from public.academic_groups
               where code not like 'DEMO-%' and code not like 'FIXTURE-%'),
    'campuses', (select count(*) from public.buildings),
    'documents', (select count(*) from public.documents where published_at <= now()),
    'hasMore', p_page < 199 and count(*) > 20,
    'accounts', coalesce(
      (select jsonb_agg(to_jsonb(row_data) order by row_data.display_name nulls last, row_data.id)
       from (select * from matches order by display_name nulls last, id limit 20) row_data),
      '[]'::jsonb
    )
  ) into result from matches;

  return result;
end;
$$;

revoke all on function public.get_admin_dashboard(text, text, integer)
from public, anon, authenticated, service_role;
grant execute on function public.get_admin_dashboard(text, text, integer) to authenticated;

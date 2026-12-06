alter table public.achievement_awards add column celebrated_at timestamptz;

create function app_private.acknowledge_pioneer()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.achievement_awards
  set celebrated_at = coalesce(celebrated_at, now())
  where edition_id = 'poly-pioneer-2026' and owner_id = (select auth.uid());
  return found;
end;
$$;
revoke all on function app_private.acknowledge_pioneer() from public, anon, authenticated, service_role;
grant execute on function app_private.acknowledge_pioneer() to authenticated;

create function public.acknowledge_poly_pioneer()
returns boolean
language sql
set search_path = ''
as $$ select app_private.acknowledge_pioneer() $$;
revoke all on function public.acknowledge_poly_pioneer() from public, anon, authenticated, service_role;
grant execute on function public.acknowledge_poly_pioneer() to authenticated;

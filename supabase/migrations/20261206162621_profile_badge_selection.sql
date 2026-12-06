alter table public.achievement_awards add column displayed boolean not null default false;
create unique index achievement_one_displayed_per_owner
on public.achievement_awards (owner_id) where displayed and owner_id is not null;

create function app_private.select_profile_badge(p_edition text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_owner uuid := auth.uid();
begin
  if v_owner is null then return false; end if;
  perform 1 from public.profiles where id = v_owner for update;
  if not found then return false; end if;
  if p_edition is not null and not exists (
    select 1 from public.achievement_awards where owner_id = v_owner and edition_id = p_edition
  ) then return false; end if;
  update public.achievement_awards set displayed = false where owner_id = v_owner and displayed;
  if p_edition is not null then
    update public.achievement_awards set displayed = true where owner_id = v_owner and edition_id = p_edition;
  end if;
  return true;
end;
$$;
revoke all on function app_private.select_profile_badge(text) from public, anon, authenticated, service_role;
grant execute on function app_private.select_profile_badge(text) to authenticated;

create function public.select_profile_badge(p_edition text)
returns boolean
language sql
set search_path = ''
as $$ select app_private.select_profile_badge(p_edition) $$;
revoke all on function public.select_profile_badge(text) from public, anon, authenticated, service_role;
grant execute on function public.select_profile_badge(text) to authenticated;

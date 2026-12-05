create table app_private.group_drafts (
  id uuid primary key,
  group_id uuid not null references public.academic_groups(id) on delete cascade,
  edited_by uuid references public.profiles(id) on delete set null,
  kind text not null check (kind in ('announcement', 'event')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 1000),
  starts_at timestamptz,
  revision integer not null check (revision > 0),
  updated_at timestamptz not null default now(),
  check ((kind = 'event') = (starts_at is not null))
);
create index group_drafts_group_recent on app_private.group_drafts(group_id, updated_at desc, id);
alter table app_private.group_drafts enable row level security;
revoke all on app_private.group_drafts from public, anon, authenticated, service_role;

create function app_private.can_manage_group_draft(p_group uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from app_private.staff_roles r
    join public.academic_groups g on g.id = p_group
    where r.profile_id = auth.uid()
      and g.code not like 'DEMO-%' and g.code not like 'FIXTURE-%'
      and (r.role = 'admin' or (r.role = 'curator' and exists (
        select 1 from app_private.curator_groups a
        where a.curator_id = r.profile_id and a.group_id = p_group
      )))
  );
$$;

create function public.get_group_drafts(p_group uuid)
returns table(id uuid, kind text, title text, body text, starts_at timestamptz, revision integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app_private.can_manage_group_draft(p_group) then
    raise exception 'group_staff_access_required' using errcode = '42501';
  end if;
  return query select d.id,d.kind,d.title,d.body,d.starts_at,d.revision
    from app_private.group_drafts d where d.group_id = p_group
    order by d.updated_at desc, d.id limit 30;
end;
$$;

create function public.save_group_draft(
  p_group uuid, p_id uuid, p_revision integer, p_kind text,
  p_title text, p_body text, p_starts_at timestamptz
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  current_draft app_private.group_drafts;
  actor uuid := auth.uid();
begin
  if not app_private.can_manage_group_draft(p_group) then
    raise exception 'group_staff_access_required' using errcode = '42501';
  end if;
  if p_id is null or p_revision is null or p_revision not between 0 and 10000
    or p_kind is null or p_kind not in ('announcement', 'event')
    or char_length(coalesce(btrim(p_title), '')) not between 1 and 120
    or char_length(coalesce(btrim(p_body), '')) not between 1 and 1000
    or ((p_kind = 'event') <> (p_starts_at is not null))
    or (p_starts_at is not null and p_starts_at not between '2020-01-01T00:00:00Z' and '2100-12-31T23:59:59Z') then
    raise exception 'invalid_group_draft' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text, 782));
  -- Lock assignment and role rows before writing.
  perform 1 from app_private.staff_roles where profile_id = actor for share;
  if exists (select 1 from app_private.staff_roles where profile_id = actor and role = 'curator') then
    perform 1 from app_private.curator_groups where curator_id = actor and group_id = p_group for share;
  end if;
  if not app_private.can_manage_group_draft(p_group) then
    raise exception 'group_staff_access_required' using errcode = '42501';
  end if;
  select * into current_draft from app_private.group_drafts d where d.id = p_id and d.group_id = p_group;
  if not found and p_revision = 0 then
    insert into app_private.group_drafts(id,group_id,edited_by,kind,title,body,starts_at,revision)
      values (p_id,p_group,actor,p_kind,btrim(p_title),btrim(p_body),p_starts_at,1)
      on conflict (id) do nothing;
    if found then return; end if;
  elsif current_draft.revision = p_revision then
    update app_private.group_drafts set edited_by=actor,kind=p_kind,title=btrim(p_title),
      body=btrim(p_body),starts_at=p_starts_at,revision=p_revision+1,updated_at=now()
    where id=p_id and group_id=p_group;
    return;
  elsif current_draft.revision = p_revision+1 and current_draft.edited_by = actor
    and (current_draft.kind,current_draft.title,current_draft.body,current_draft.starts_at)
      is not distinct from (p_kind,btrim(p_title),btrim(p_body),p_starts_at) then
    return;
  end if;
  raise exception 'draft_changed' using errcode = '40001';
end;
$$;

revoke all on function app_private.can_manage_group_draft(uuid), public.get_group_drafts(uuid),
  public.save_group_draft(uuid, uuid, integer, text, text, text, timestamptz)
from public, anon, authenticated, service_role;
grant execute on function public.get_group_drafts(uuid),
  public.save_group_draft(uuid, uuid, integer, text, text, text, timestamptz)
to authenticated;

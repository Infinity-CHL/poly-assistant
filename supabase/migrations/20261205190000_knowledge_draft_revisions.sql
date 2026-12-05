create table app_private.knowledge_draft_revisions (
  document_id uuid not null references public.documents(id) on delete cascade,
  revision integer not null check (revision > 0),
  base_fingerprint text not null,
  editor_id uuid references public.profiles(id) on delete set null default auth.uid(),
  saved_at timestamptz not null default now(),
  title text not null check (char_length(btrim(title)) between 1 and 240),
  summary text not null check (char_length(btrim(summary)) between 1 and 600),
  review_note text not null check (char_length(btrim(review_note)) between 1 and 600),
  primary key (document_id, revision)
);

alter table app_private.knowledge_draft_revisions enable row level security;
revoke all on app_private.knowledge_draft_revisions from public, anon, authenticated, service_role;

create function public.get_admin_knowledge_draft(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from app_private.staff_roles where profile_id = auth.uid() and role = 'admin') then
    raise exception 'admin_access_required' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'title', coalesce(r.title, d.title),
      'summary', coalesce(r.summary, d.knowledge_answer ->> 'summary', ''),
      'reviewNote', coalesce(r.review_note, d.knowledge_review_note),
      'sourceUrl', d.source_url, 'revision', coalesce(r.revision, 0),
      'base', d.knowledge_fingerprint, 'savedAt', r.saved_at,
      'sourceChanged', r.base_fingerprint is distinct from d.knowledge_fingerprint and r.revision is not null
    )
    from public.documents d
    left join lateral (
      select * from app_private.knowledge_draft_revisions where document_id = d.id
      order by revision desc limit 1
    ) r on true
    where d.slug = p_slug and d.knowledge_review_status = 'draft' and d.published_at is null
      and not d.knowledge_is_demo and d.knowledge_source_id is not null
  );
end;
$$;

create function public.save_admin_knowledge_draft(p_slug text, p_base text, p_revision integer,
  p_title text, p_summary text, p_review_note text)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  draft public.documents%rowtype;
  latest app_private.knowledge_draft_revisions%rowtype;
  known_revision integer;
begin
  if not exists (select 1 from app_private.staff_roles where profile_id = auth.uid() and role = 'admin') then
    raise exception 'admin_access_required' using errcode = '42501';
  end if;
  p_title := btrim(p_title);
  p_summary := btrim(p_summary);
  p_review_note := btrim(p_review_note);
  if p_revision is null or p_revision < 0
    or not coalesce(char_length(p_title) between 1 and 240, false)
    or not coalesce(char_length(p_summary) between 1 and 600, false)
    or not coalesce(char_length(p_review_note) between 1 and 600, false) then
    raise exception 'invalid_knowledge_draft' using errcode = '22023';
  end if;
  select * into draft from public.documents
  where slug = p_slug and knowledge_review_status = 'draft' and published_at is null
    and not knowledge_is_demo and knowledge_source_id is not null
  for update;
  if not found or p_base is distinct from draft.knowledge_fingerprint then
    raise exception 'stale_knowledge_draft' using errcode = '40001';
  end if;
  select * into latest from app_private.knowledge_draft_revisions
  where document_id = draft.id order by revision desc limit 1;
  known_revision := coalesce(latest.revision, 0);
  if p_revision = known_revision - 1
    and latest.editor_id = auth.uid() and latest.base_fingerprint = p_base
    and (latest.title, latest.summary, latest.review_note) = (p_title, p_summary, p_review_note) then
    return known_revision;
  end if;
  if p_revision <> known_revision then
    raise exception 'stale_knowledge_draft' using errcode = '40001';
  end if;
  insert into app_private.knowledge_draft_revisions (document_id, revision, base_fingerprint, title, summary, review_note)
  values (draft.id, known_revision + 1, p_base, p_title, p_summary, p_review_note);
  return known_revision + 1;
end;
$$;

revoke all on function public.get_admin_knowledge_draft(text) from public, anon, authenticated, service_role;
revoke all on function public.save_admin_knowledge_draft(text,text,integer,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.get_admin_knowledge_draft(text) to authenticated;
grant execute on function public.save_admin_knowledge_draft(text,text,integer,text,text,text) to authenticated;

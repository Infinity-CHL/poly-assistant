create table public.knowledge_sources (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (char_length(btrim(title)) between 1 and 240),
  url text not null unique check (url like 'https://%'),
  publisher text not null,
  purpose text not null,
  checked_on date not null,
  availability text not null check (availability in ('available', 'unavailable')),
  reuse_policy text not null,
  unique (id, url)
);

alter table public.documents
  add column knowledge_source_id text,
  add column knowledge_source_section text,
  add column knowledge_question text,
  add column knowledge_answer jsonb,
  add column knowledge_keywords text[],
  add column knowledge_alternatives text[],
  add column knowledge_verified_on date,
  add column knowledge_updated_on date,
  add column knowledge_review_status text,
  add column knowledge_review_note text,
  add column knowledge_is_demo boolean not null default false,
  add column knowledge_fingerprint text,
  add constraint documents_knowledge_source_fkey foreign key (knowledge_source_id, source_url)
    references public.knowledge_sources(id, url),
  add constraint documents_knowledge_metadata check (
    knowledge_source_id is null or (
      source_url is not null and knowledge_question is not null and knowledge_source_section is not null
      and knowledge_answer is not null and jsonb_typeof(knowledge_answer) = 'object'
      and knowledge_keywords is not null and cardinality(knowledge_keywords) > 0
      and knowledge_alternatives is not null and cardinality(knowledge_alternatives) > 0
      and knowledge_review_status is not null and knowledge_review_status in ('verified', 'draft')
      and knowledge_fingerprint is not null
      and (knowledge_updated_on is null or (knowledge_verified_on is not null and knowledge_updated_on <= knowledge_verified_on))
      and ((knowledge_review_status = 'verified' and knowledge_verified_on is not null and not knowledge_is_demo)
           or (knowledge_review_status = 'draft' and knowledge_review_note is not null))
    )
  ),
  add constraint documents_knowledge_publication check (
    published_at is null or (
      not knowledge_is_demo and (
        (knowledge_source_id is null and knowledge_review_status is null)
        or (knowledge_source_id is not null and knowledge_review_status = 'verified')
      )
    )
  );

create index documents_knowledge_source_id_idx on public.documents (knowledge_source_id)
where knowledge_source_id is not null;

alter table public.knowledge_sources enable row level security;
revoke all on public.knowledge_sources from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.knowledge_sources to service_role;
grant select (id, title, url, publisher) on public.knowledge_sources to anon, authenticated;

create policy knowledge_sources_published_read on public.knowledge_sources
for select to anon, authenticated using (
  exists (
    select 1 from public.documents as doc
    where doc.knowledge_source_id = knowledge_sources.id and doc.published_at <= now()
  )
);

create view public.knowledge_documents with (security_invoker = true) as
select
  doc.slug as id,
  doc.title,
  replace(category.slug, '-', '_') as category,
  doc.knowledge_question as question,
  doc.knowledge_answer as answer,
  doc.knowledge_keywords as keywords,
  doc.knowledge_alternatives as alternative_questions,
  doc.knowledge_verified_on as verified_on,
  doc.knowledge_updated_on as source_updated_on,
  doc.published_at,
  source.id as source_id,
  source.title as source_title,
  source.url as source_url,
  source.publisher as source_publisher,
  doc.knowledge_source_section as source_section,
  doc.title || ' ' || array_to_string(doc.knowledge_keywords, ' ') as search_text
from public.documents as doc
join public.document_categories as category on category.id = doc.category_id
join public.knowledge_sources as source on source.id = doc.knowledge_source_id
where doc.published_at <= now() and doc.knowledge_review_status = 'verified'
  and not doc.knowledge_is_demo;

revoke all on public.knowledge_documents from public, anon, authenticated, service_role;
grant select on public.knowledge_documents to anon, authenticated, service_role;

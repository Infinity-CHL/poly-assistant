begin;

create table public.app_releases (
  version text primary key check (version ~ '^(0|[1-9][0-9]*)[.](0|[1-9][0-9]*)[.](0|[1-9][0-9]*)$'),
  sha text not null unique check (sha ~ '^[0-9a-f]{40}$'),
  title text not null check (char_length(title) between 1 and 120),
  summary text not null check (char_length(summary) between 1 and 280),
  notes jsonb not null check (jsonb_typeof(notes) = 'object'),
  beta boolean not null default true,
  published_at timestamptz not null default now()
);
create table public.app_release_reads (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  version text not null references public.app_releases(version),
  primary key (owner_id, version)
);
alter table public.app_releases enable row level security;
alter table public.app_release_reads enable row level security;
revoke all on public.app_releases, public.app_release_reads from public, anon, authenticated, service_role;
grant select on public.app_releases to anon, authenticated, service_role;
grant insert on public.app_releases to service_role;
grant select, insert on public.app_release_reads to authenticated;
create policy read_published_app_releases on public.app_releases for select to anon, authenticated using (true);
create policy read_own_release_receipts on public.app_release_reads for select to authenticated using (owner_id = (select auth.uid()));
create policy insert_own_release_receipts on public.app_release_reads for insert to authenticated with check (owner_id = (select auth.uid()));

commit;

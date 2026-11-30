import type { PGlite } from '@electric-sql/pglite'

export async function initializeStorage(db: PGlite) {
  // Hosted Supabase provisions these relations and grants before project migrations.
  await db.exec(`
    create schema storage;
    create table storage.buckets (
      id text primary key,
      name text,
      public boolean,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      bucket_id text references storage.buckets(id),
      name text,
      owner_id text
    );
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated, anon;
    grant select, insert, delete on storage.objects to authenticated, anon;
  `)
}

import type { PGlite } from '@electric-sql/pglite'

export async function initializeIdentities(db: PGlite) {
  await db.exec(`
    alter table auth.users
      add column if not exists email text,
      add column if not exists is_anonymous boolean not null default false,
      add column if not exists email_confirmed_at timestamptz,
      add column if not exists encrypted_password text;
    create table auth.identities (
      user_id uuid not null references auth.users(id) on delete cascade,
      provider text not null, provider_id text not null, identity_data jsonb,
      id uuid primary key default gen_random_uuid(),
      unique(provider, provider_id)
    );
    grant usage on schema auth to supabase_auth_admin;
    grant select, insert, update on auth.users, auth.identities to supabase_auth_admin;
  `)
}

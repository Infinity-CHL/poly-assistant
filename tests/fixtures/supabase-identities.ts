import type { PGlite } from '@electric-sql/pglite'

export async function initializeIdentities(db: PGlite) {
  await db.exec(`
    create table auth.identities (
      user_id uuid not null references auth.users(id) on delete cascade,
      provider text not null, provider_id text not null, identity_data jsonb,
      unique(provider, provider_id)
    );
    grant usage on schema auth to supabase_auth_admin;
    grant select, insert, update on auth.users, auth.identities to supabase_auth_admin;
  `)
}

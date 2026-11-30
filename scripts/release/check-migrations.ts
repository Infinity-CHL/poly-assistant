import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { migrationPlan, readCandidate } from './release-plan.ts'

migrationPlan()
readCandidate()
const db = await PGlite.create()
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create role supabase_auth_admin;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table auth.users(id uuid primary key);
    grant usage on schema auth to authenticated, anon;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(bucket_id text references storage.buckets(id), name text, owner_id text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated, anon;
    grant select, insert, delete on storage.objects to authenticated, anon;
  `)
  const files = (await readdir('supabase/migrations'))
    .filter((name) => name.endsWith('.sql'))
    .sort()
  for (const name of files) {
    await db.exec(await readFile('supabase/migrations/' + name, 'utf8'))
    console.log('OK ' + name)
  }
  await db.query(
    "insert into public.app_releases(version,sha,title,summary,notes) values ('0.1.2',$1,'Title','Summary','{}')",
    ['a'.repeat(40)],
  )
  await db.query(
    "insert into public.app_releases(version,sha,title,summary,notes) values ('0.1.2',$1,'Title','Summary','{}') on conflict do nothing",
    ['a'.repeat(40)],
  )
  const first = '11111111-1111-4111-8111-111111111111'
  const second = '22222222-2222-4222-8222-222222222222'
  await db.query('insert into auth.users values ($1),($2)', [first, second])
  await db.exec('set role authenticated')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [first])
  await db.query(
    "insert into public.app_release_reads(version) values ('0.1.2')",
  )
  assert.equal(
    (await db.query('select * from public.app_releases')).rows.length,
    1,
  )
  await assert.rejects(
    db.query('delete from public.app_releases'),
    /permission denied/,
  )
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
    second,
  ])
  assert.equal(
    (await db.query('select * from public.app_release_reads')).rows.length,
    0,
  )
  await assert.rejects(
    db.query(
      "insert into public.app_release_reads(owner_id,version) values ($1,'0.1.2')",
      [first],
    ),
    /row-level security/,
  )
  await db.exec('reset role; set role anon')
  assert.equal(
    (await db.query('select * from public.app_releases')).rows.length,
    1,
  )
  await assert.rejects(
    db.query('select * from public.app_release_reads'),
    /permission denied/,
  )
} finally {
  await db.close()
}

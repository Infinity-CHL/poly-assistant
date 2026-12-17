import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import { initializeIdentities } from '../fixtures/supabase-identities.ts'

test('Auth accepts trusted guest events and only matching, verified Gmail identities', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create role supabase_auth_admin;
      create schema auth;
      create table auth.users(
        id uuid primary key default gen_random_uuid(), email text,
        email_confirmed_at timestamptz, encrypted_password text,
        is_anonymous boolean not null default false
      );
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    `)
    await initializeIdentities(db)
    for (const migration of [
      '20261127180000_catalog_and_schedule',
      '20261127180100_student_data',
      '20261204100000_account_integrity',
      '20261217123823_google_identity_guard',
    ]) {
      await db.exec(
        await readFile(
          new URL(
            '../../supabase/migrations/' + migration + '.sql',
            import.meta.url,
          ),
          'utf8',
        ),
      )
    }
    const hook = async (user: object) =>
      (
        await db.query<{ result: object }>(
          'select public.hook_validate_new_account_with_guests($1::jsonb) result',
          [JSON.stringify({ user })],
        )
      ).rows[0]!.result
    for (const role of ['anon', 'authenticated', 'service_role']) {
      await db.exec('reset role; set role ' + role)
      await assert.rejects(hook({ is_anonymous: true }), { code: '42501' })
      await assert.rejects(db.exec('select * from auth.identities'), {
        code: '42501',
      })
    }
    await db.exec('reset role; set role supabase_auth_admin')
    assert.deepEqual(await hook({ is_anonymous: true }), {})
    assert.deepEqual(await hook({ email: 'student@example.org' }), {})
    for (const user of [
      { user_metadata: { is_anonymous: true } },
      { is_anonymous: 'true' },
      { is_anonymous: true, email: 'student@sub.mailinator.com' },
      { email: 'student@MAILINATOR.COM' },
    ])
      assert.ok('error' in (await hook(user)))

    await db.exec('reset role')
    const account = async (email: string, confirmed = true, guest = false) =>
      (
        await db.query<{ id: string }>(
          'insert into auth.users(email,email_confirmed_at,is_anonymous) values ($1,case when $2 then now() end,$3) returning id',
          [email, confirmed, guest],
        )
      ).rows[0]!.id
    const email = 'alpha@gmail.com'
    const owner = await account(email)
    const other = await account('beta@gmail.com')
    const pending = await account('pending@gmail.com', false)
    const orphan = await account('orphan@gmail.com', false)
    const guest = await account('guest@gmail.com', false, true)
    const external = await account('third@example.org')
    await db.exec('set role supabase_auth_admin')
    await db.query(
      "insert into auth.identities values ($1,'email','a','{}'),($2,'email','b','{}')",
      [owner, pending],
    )
    const insert = (id: string, claims: object, sub = '123') =>
      db.query("insert into auth.identities values ($1,'google',$2,$3)", [
        id,
        sub,
        JSON.stringify({ sub, email, email_verified: true, ...claims }),
      ])
    const denied = { code: '23514' }
    await assert.rejects(insert(other, {}), denied)
    await assert.rejects(
      insert(pending, { email: 'pending@gmail.com' }),
      denied,
    )
    await assert.rejects(insert(guest, { email: 'guest@gmail.com' }), denied)
    await assert.rejects(
      insert(external, { email: 'third@example.org', hd: 'example.org' }),
      denied,
    )
    for (const claims of [
      { email_verified: false },
      { email_verified: 'true' },
      { email_verified: null },
      { email: null },
      { sub: 'other' },
      { sub: null },
    ])
      await assert.rejects(insert(owner, claims), denied)
    await assert.rejects(insert(orphan, { email: 'orphan@gmail.com' }), denied)
    await db.exec('begin')
    const first = await account('first@gmail.com', false)
    await insert(first, { email: 'first@gmail.com' }, '456')
    await db.exec('commit')
    await insert(owner, {})
    await assert.rejects(insert(owner, {}), { code: '23505' })
    await assert.rejects(insert(owner, {}, 'different-sub'), denied)
    await assert.rejects(insert(owner, { sub: '789' }, '789'), denied)
    await db.exec(
      "update auth.identities set identity_data = identity_data where provider_id = '123'",
    )
    await assert.rejects(
      db.query(
        "update auth.identities set user_id=$1 where provider_id='123'",
        [other],
      ),
      denied,
    )
    await assert.rejects(
      db.exec(
        "update auth.identities set identity_data='{}' where provider_id='123'",
      ),
      denied,
    )
    assert.deepEqual(
      (
        await db.query(
          "select user_id from auth.identities where provider_id='123'",
        )
      ).rows,
      [{ user_id: owner }],
    )
  } finally {
    await db.close()
  }
})

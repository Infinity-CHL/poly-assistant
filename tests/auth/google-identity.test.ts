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
    const guard = await readFile(
      new URL('../../supabase/migrations/20261217123823_google_identity_guard.sql', import.meta.url),
      'utf8',
    )
    await db.exec(`
      insert into auth.users(email,email_confirmed_at) values ('prior@gmail.com',now());
      insert into auth.identities(user_id,provider,provider_id,identity_data)
      select id, 'google', s, jsonb_build_object('sub',s,'email',email,'email_verified',true)
      from auth.users cross join unnest(array['prior','duplicate']) s;
    `)
    await assert.rejects(db.exec(guard), { code: '23505' })
    await db.exec('rollback')
    assert.deepEqual((await db.query(`
      select count(*)::int as preserved,
        to_regclass('app_private.google_identity_owners') is null as reverted
      from auth.identities
    `)).rows, [{ preserved: 2, reverted: true }])
    // Remove only the test's conflicting fixture, outside the migration.
    await db.exec("delete from auth.identities where provider_id='duplicate'")
    await db.exec(guard)
    const checkOwners = async (count: number) => {
      const { rows } = await db.query(`
        select count(*)::int as total, count(i.id)::int as linked, count(o.identity_id)::int as registered
        from app_private.google_identity_owners o full join
          (select user_id,id from auth.identities where provider='google') i
        on o.user_id=i.user_id and o.identity_id=i.id
      `)
      assert.deepEqual(rows, [{ total: count, linked: count, registered: count }])
    }
    await checkOwners(1)
    await db.exec(`
      begin;
      savepoint unlink;
      delete from auth.identities where provider_id='prior';
    `)
    await checkOwners(0)
    await db.exec('rollback to unlink; commit')
    await checkOwners(1)
    await db.exec("delete from auth.users where email='prior@gmail.com'")
    await checkOwners(0)
    const hook = async (user: object) =>
      (
        await db.query<{ result: object }>(
          'select public.hook_validate_new_account_with_guests($1::jsonb) result',
          [JSON.stringify({ user })],
        )
      ).rows[0]!.result
    for (const role of ['anon', 'authenticated', 'service_role', 'supabase_auth_admin']) {
      const acl = await db.query(
        `select has_table_privilege($1, 'app_private.google_signup_proofs',
                  'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') as proof,
                has_table_privilege($1, 'app_private.google_identity_owners',
                  'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as owners,
                has_function_privilege($1, 'app_private.sync_google_identity_owner()', 'EXECUTE') as sync,
                has_function_privilege($1, 'app_private.issue_google_signup_proof()', 'EXECUTE') as issue,
                has_function_privilege($1, 'app_private.revoke_google_signup_proof()', 'EXECUTE') as invalidate,
                has_function_privilege($1, 'app_private.expire_google_signup_proof()', 'EXECUTE') as expire,
                has_function_privilege($1, 'app_private.guard_google_identity()', 'EXECUTE') as guard`,
        [role],
      )
      assert.deepEqual(acl.rows, [{
        proof: false, owners: false, sync: false, issue: false,
        invalidate: false, expire: false, guard: false,
      }])
    }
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
    await db.transaction(async (tx) => {
      await tx.query('update auth.users set email=email where id=$1', [orphan])
      await tx.exec('savepoint old_row')
      await assert.rejects(tx.query(
        `insert into auth.identities values ($1,'google','old',
          '{"email":"orphan@gmail.com","sub":"old","email_verified":true}')`,
        [orphan],
      ), denied)
      await tx.exec('rollback to old_row')
    })
    await db.exec('begin')
    await db.exec('savepoint new_user')
    const first = await account('first@gmail.com', false)
    await db.exec('release savepoint new_user; savepoint before_link')
    await insert(first, { email: 'first@gmail.com' }, '456')
    await db.exec('rollback to before_link')
    await insert(first, { email: 'first@gmail.com' }, '456')
    await db.exec('reset role')
    const proofs = async () =>
      (await db.query('select owner_id from app_private.google_signup_proofs')).rows
    assert.deepEqual(await proofs(), [])
    await db.exec('savepoint consumed')
    await db.query('delete from auth.identities where user_id=$1', [first])
    await db.exec('set role supabase_auth_admin')
    await assert.rejects(insert(first, { email: 'first@gmail.com' }, '457'), denied)
    await db.exec('rollback to consumed')
    await db.exec('commit')
    await db.exec('reset role')
    await db.exec('begin')
    const discarded = await account('discarded@gmail.com', false)
    assert.deepEqual(await proofs(), [{ owner_id: discarded }])
    await db.exec('rollback')
    assert.deepEqual(await proofs(), [])
    assert.deepEqual((await db.query('select id from auth.users where id=$1', [discarded])).rows, [])
    await account('unused@gmail.com', false)
    assert.deepEqual(await proofs(), [])
    for (const [change, confirmed] of [
      ['set constraints all immediate', false],
      [`update auth.users set email='changed@gmail.com' where email='initial@gmail.com';
        update auth.users set email='initial@gmail.com' where email='changed@gmail.com'`, false],
      ["update auth.users set email_confirmed_at=now() where email='initial@gmail.com'", true],
    ] as const) {
      await db.exec('begin')
      const id = await account('initial@gmail.com', false)
      await db.exec('savepoint original')
      await db.exec(change)
      assert.deepEqual(await proofs(), [])
      await db.exec('set role supabase_auth_admin')
      const link = () => insert(id, { email: 'initial@gmail.com' }, 'ordered')
      if (confirmed) await link()
      else await assert.rejects(link(), denied)
      await db.exec('rollback to original')
      assert.deepEqual(await proofs(), [{ owner_id: id }])
      await db.exec('rollback')
    }
    await db.exec('set role supabase_auth_admin')
    await insert(owner, {})
    await assert.rejects(insert(owner, {}), { code: '23505' })
    await assert.rejects(insert(owner, {}, 'different-sub'), denied)
    await assert.rejects(insert(owner, { sub: '789' }, '789'), denied)
    await db.exec(
      "update auth.identities set identity_data = identity_data where provider_id = '123'",
    )
    await assert.rejects(
      db.exec("update auth.identities set id=gen_random_uuid() where provider_id='123'"),
      denied,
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
    await db.exec('reset role')
    await checkOwners(2)
    await db.exec("delete from auth.identities where provider='email'")
    await checkOwners(2)
    await db.exec("delete from auth.identities where provider_id='123'")
    await checkOwners(1)
    await insert(owner, {}, 'replacement')
    await checkOwners(2)
  } finally {
    await db.close()
  }
})

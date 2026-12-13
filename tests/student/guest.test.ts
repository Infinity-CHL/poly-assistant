import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../src/shared/api/database.types.ts'
import { createGuestSession } from '../../src/features/guest-demo/model/guest-session.ts'
import { initializeStorage } from '../fixtures/supabase-storage.ts'

const first = '11111111-1111-4111-8111-111111111111'
const second = '22222222-2222-4222-8222-222222222222'
const student = '33333333-3333-4333-8333-333333333333'

test('guest initializer signs in once, reuses the session, and does not replace a student or expired guest', async () => {
  let active: { user: { id: string; is_anonymous: boolean } } | null = null
  let signups = 0
  let requests = 0
  let expired = false
  const demo = {
    guestId: first, expiresAt: '2026-12-14T11:00:00Z', date: '2026-12-13', group: 'DEMO-01',
    lessons: [{ starts: '10:40', ends: '12:10', room: 'Д-101', ru: 'Пример', en: 'Example' }],
    tasks: [{ dueOn: '2026-12-14', ru: 'Отчёт', en: 'Report' }],
  }
  const prepare = createGuestSession({
    auth: {
      async getSession() { return { data: { session: active }, error: null } },
      async signInAnonymously() {
        signups++
        active = { user: { id: first, is_anonymous: true } }
        return { data: { session: active }, error: null }
      },
    },
    async rpc(name: string) {
      assert.equal(name, 'initialize_guest_demo')
      requests++
      return expired ? { error: { message: 'guest_expired' } } : { data: demo, error: null }
    },
  } as unknown as SupabaseClient<Database>)
  const promise = prepare()
  assert.equal(prepare(), promise)
  assert.deepEqual(await promise, { status: 'ready', demo })
  assert.deepEqual(await prepare(), { status: 'ready', demo })
  assert.equal(signups, 1)
  assert.equal(requests, 2)

  expired = true
  assert.deepEqual(await prepare(), { status: 'expired' })
  assert.equal(signups, 1)
  active = { user: { id: student, is_anonymous: false } }
  assert.deepEqual(await prepare(), { status: 'unavailable' })
  assert.equal(signups, 1)
  assert.equal(requests, 3)
})

test('guest SQL scopes a fixed 24-hour snapshot to the signed caller and protects the student API and Storage', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role authenticator;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users(
        id uuid primary key, is_anonymous boolean not null default false,
        created_at timestamptz not null default now(), email text, phone text
      );
      create function auth.uid() returns uuid language sql stable as $$
        select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
      $$;
      grant usage on schema auth to authenticated;
    `)
    await initializeStorage(db)
    for (const migration of [
      '20261127180000_catalog_and_schedule.sql',
      '20261127180100_student_data.sql',
      '20261201100000_profile_avatars.sql',
      '20261213124214_guest_sessions.sql',
    ]) await db.exec(await readFile(new URL('../../supabase/migrations/' + migration, import.meta.url), 'utf8'))

    await db.query('insert into auth.users(id,is_anonymous) values ($1,true),($2,true),($3,false)', [first, second, student])
    assert.deepEqual((await db.query('select id from public.profiles')).rows, [{ id: student }])
    await db.query("insert into public.tasks(owner_id,title) values ($1,'Student only')", [student])
    await db.query("insert into storage.objects(bucket_id,name,owner_id) values ('profile-avatars',$1,$2)", [
      first + '/33333333-3333-4333-8333-333333333333.jpg', first,
    ])

    async function signAs(id: string, guest: boolean) {
      await db.exec('reset role; set role authenticated')
      await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: id, is_anonymous: guest })])
    }
    async function boundary(path: string, method: string) {
      await db.query("select set_config('request.path',$1,false),set_config('request.method',$2,false)", [path, method])
      return db.query('select public.enforce_guest_api_boundary()')
    }
    const initialize = async () => (await db.query<{ demo: { guestId: string; expiresAt: string } }>(
      'select public.initialize_guest_demo() as demo',
    )).rows[0]!.demo

    await signAs(first, true)
    await assert.rejects(initialize(), { message: 'guest_disabled' })
    await db.exec('reset role; update app_private.guest_demo_settings set enabled = true')
    await signAs(first, true)
    await boundary('/rpc/initialize_guest_demo', 'POST')
    const own = await initialize()
    assert.equal(own.guestId, first)
    assert.deepEqual(await initialize(), own)
    assert.equal((await db.query('select * from public.tasks')).rows.length, 0)
    assert.equal((await db.query('select name from storage.objects')).rows.length, 0)
    await assert.rejects(db.query("insert into public.tasks(title) values ('Blocked')"), { code: '42501' })
    await assert.rejects(boundary('/rpc/refresh_student_notifications', 'POST'), { message: 'guest_api_forbidden' })
    await assert.rejects(boundary('/rpc/initialize_guest_demo', 'GET'), { message: 'guest_api_forbidden' })

    await signAs(second, true)
    assert.equal((await initialize()).guestId, second)
    await assert.rejects(db.query('select * from app_private.guest_demos'), { code: '42501' })
    await signAs(student, false)
    await boundary('/tasks', 'GET')
    assert.deepEqual((await db.query('select title from public.tasks')).rows, [{ title: 'Student only' }])
    await assert.rejects(initialize(), { message: 'guest_account_required' })

    await db.exec('reset role')
    const stored = await db.query<{ duration: number }>(`
      select extract(epoch from (d.expires_at - u.created_at))::int as duration
      from app_private.guest_demos d join auth.users u on u.id = d.owner_id
    `)
    assert.deepEqual(stored.rows.map(({ duration }) => duration), [86400, 86400])
    await assert.rejects(db.query('update auth.users set is_anonymous=false where id=$1', [first]), { message: 'guest_conversion_forbidden' })
    await db.query("update auth.users set created_at=now()-interval '25 hours' where id=$1", [first])
    await signAs(first, true)
    await assert.rejects(initialize(), { message: 'guest_expired' })
    await signAs(second, true)
    assert.equal((await initialize()).guestId, second)
  } finally { await db.close() }
})

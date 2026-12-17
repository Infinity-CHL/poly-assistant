import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../src/shared/api/database.types.ts'
import { createGuestSession } from '../../src/features/guest-demo/model/guest-session.ts'
import { initializeStorage } from '../fixtures/supabase-storage.ts'
import { initializeIdentities } from '../fixtures/supabase-identities.ts'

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

test('guest CAPTCHA is required only before signup and consumed once across concurrent entry', async () => {
  let session: { user: { id: string; is_anonymous: boolean } } | null = null
  let signups = 0
  let tokens = 0
  const demo = {
    guestId: first, expiresAt: '2026-12-14T11:00:00Z', date: '2026-12-13', group: 'DEMO-01',
    lessons: [], tasks: [],
  }
  const prepare = createGuestSession({
    auth: {
      async getSession() { return { data: { session }, error: null } },
      async signInAnonymously({ options }: { options: { captchaToken: string } }) {
        signups++
        assert.equal(options.captchaToken, 'test-captcha-token')
        session = { user: { id: first, is_anonymous: true } }
        return { data: { session }, error: null }
      },
    },
    async rpc() { return { data: demo, error: null } },
  } as unknown as SupabaseClient<Database>, true)
  assert.deepEqual(await prepare(), { status: 'captcha_required' })
  const take = () => { tokens++; return { captchaToken: 'test-captcha-token' } }
  const firstAttempt = prepare(take)
  assert.equal(prepare(take), firstAttempt)
  assert.equal((await firstAttempt).status, 'ready')
  assert.equal((await prepare(take)).status, 'ready')
  assert.equal(signups, 1)
  assert.equal(tokens, 1)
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

test('full guest workspace seals private routes and charges only new assistant generations', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role authenticator;
      create role service_role bypassrls; create role supabase_auth_admin;
      create schema auth;
      create table auth.users(
        id uuid primary key, is_anonymous boolean not null default false,
        created_at timestamptz not null default now(), email text, phone text
      );
      create function auth.uid() returns uuid language sql stable as $$
        select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
      $$;
      create table auth.sessions(id uuid primary key, user_id uuid not null references auth.users on delete cascade);
      create table auth.refresh_tokens(token text primary key, session_id uuid not null references auth.sessions on delete cascade);
      grant usage on schema auth to anon, authenticated;
    `)
    await initializeStorage(db)
    await initializeIdentities(db)
    const directory = new URL('../../supabase/migrations/', import.meta.url)
    for (const migration of (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort())
      await db.exec(await readFile(new URL(migration, directory), 'utf8'))
    await db.query('insert into auth.users(id,is_anonymous) values ($1,true),($2,true),($3,false)', [first, second, student])
    await db.query("insert into public.tasks(owner_id,title) values ($1,'Student only')", [student])
    await db.exec("insert into public.academic_groups (code) values ('261-322'); update app_private.guest_demo_settings set enabled = true")

    async function signAs(id: string, guest: boolean, sessionId = randomUUID()) {
      await db.exec('reset role; set role authenticated')
      await db.query("select set_config('request.jwt.claims',$1,false)", [
        JSON.stringify({ sub: id, is_anonymous: guest, session_id: sessionId }),
      ])
    }
    async function boundary(path: string, method: string) {
      await db.query("select set_config('request.path',$1,false),set_config('request.method',$2,false)", [path, method])
      return db.exec('select public.enforce_guest_api_boundary()')
    }

    await signAs(first, true)
    await boundary('/rpc/initialize_guest_demo', 'POST')
    await db.exec('select public.initialize_guest_demo()')
    await boundary('/tasks', 'POST')
    await db.exec("insert into public.tasks(title) values ('Guest only')")
    await db.exec("delete from public.tasks where title = 'Решить задачи по графам'")
    await db.exec('select public.initialize_guest_demo()')
    assert.deepEqual((await db.query('select title from public.tasks order by title')).rows, [
      { title: 'Guest only' }, { title: 'Подготовить отчёт по лабораторной' },
    ])
    await assert.rejects(db.query("insert into public.tasks(owner_id,title) values ($1,'Forbidden')", [student]), { code: '42501' })
    assert.deepEqual((await db.query('select code from public.academic_groups')).rows, [{ code: 'DEMO-01' }])
    const schedule = await db.query<{ count: number }>('select count(*)::int as count from public.schedule_calendar')
    assert.equal(schedule.rows[0]?.count, 24)
    await assert.rejects(boundary('/rpc/get_admin_dashboard', 'POST'), { code: '42501' })
    await assert.rejects(boundary('/rpc/save_push_device', 'POST'), { code: '42501' })
    await assert.rejects(boundary('/profiles', 'PATCH'), { code: '42501' })
    await assert.rejects(boundary('/chat_messages', 'POST'), { code: '42501' })
    assert.equal((await db.query('select * from storage.objects')).rows.length, 0)
    await assert.rejects(db.query('select public.get_guest_assistant_quota($1)', [first]), { code: '42501' })

    await signAs(second, true)
    await db.exec('select public.initialize_guest_demo()')
    assert.deepEqual((await db.query('select distinct owner_id from public.tasks')).rows, [{ owner_id: second }])
    await signAs(student, false)
    assert.deepEqual((await db.query('select title from public.tasks')).rows, [{ title: 'Student only' }])
    assert.deepEqual((await db.query('select code from public.academic_groups')).rows, [{ code: '261-322' }])
    assert.equal((await db.query('select id from public.schedule_calendar')).rows.length, 0)

    await db.exec('reset role; set role service_role')
    const quota = async (id: string) => (await db.query<{ remaining: number }>(
      'select public.get_guest_assistant_quota($1) as remaining', [id],
    )).rows[0]?.remaining
    assert.equal(await quota(first), 20)
    const chat = randomUUID()
    function begin(owner: string, turnChat: string, message: string, attempt: string, limit = 100) {
      return db.query<{ result: { run: boolean; answerId: string } }>(
        'select public.begin_assistant_turn($1,$2,true,$3,$4,$5,10,100,100,20,$6,10000,1) as result',
        [owner, turnChat, message, attempt, 'Добавь задачу', limit],
      )
    }
    const message = randomUUID()
    const attempt = randomUUID()
    const [started, blocked] = await Promise.allSettled([
      begin(first, chat, message, attempt),
      begin(second, randomUUID(), randomUUID(), randomUUID()),
    ])
    assert.equal(started.status, 'fulfilled')
    assert.equal(blocked.status, 'rejected')
    if (started.status !== 'fulfilled' || blocked.status !== 'rejected') throw new Error('Unexpected slot result')
    assert.match(String(blocked.reason), /queue_full/)
    assert.equal(await quota(first), 19)
    assert.equal(await quota(second), 20)

    const answer = started.value.rows[0]!.result.answerId
    const action = randomUUID()
    await db.exec('reset role')
    await db.query(`update public.chat_messages set status='completed', content='Подтверди создание',
      assistant_metadata=$2::jsonb where id=$1`, [answer, JSON.stringify({
      blocks: [], sources: [], context: { topic: 'tasks' },
      taskAction: {
        id: action, kind: 'create_task', before: null, state: 'awaiting_confirmation',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        after: { title: 'Гостевая лабораторная', description: null, dueAt: null, priority: 'normal', status: 'pending' },
      },
    })])
    await db.exec('update app_private.assistant_provider_slot set owner_id=null, attempt_id=null, valid_until=null; set role service_role')
    const decide = (owner: string) => db.query<{ result: { taskAction: { state: string } } }>(
      "select public.decide_assistant_task_action($1,$2,$3,$4,'confirm') as result",
      [owner, chat, answer, action],
    )
    await assert.rejects(decide(second), /chat_not_found/)
    assert.equal((await decide(first)).rows[0]?.result.taskAction.state, 'completed')
    await decide(first)
    assert.equal(await quota(first), 19)
    assert.equal((await begin(first, chat, message, attempt)).rows[0]?.result.run, false)
    assert.equal(await quota(first), 19)
    await assert.rejects(begin(second, chat, randomUUID(), randomUUID()), /chat_not_found/)

    await db.exec('reset role')
    await db.query('update app_private.guest_demos set ai_requests=19 where owner_id=$1', [first])
    await signAs(first, true)
    assert.equal((await db.query("select id from public.tasks where title='Гостевая лабораторная'")).rows.length, 1)
    await db.exec('reset role; set role service_role')
    await assert.rejects(begin(first, chat, randomUUID(), randomUUID(), 1), /server_quota_exceeded/)
    assert.equal(await quota(first), 1)
    const final = randomUUID()
    await begin(first, chat, final, randomUUID())
    await db.exec(`reset role;
      update public.chat_messages set status='completed', content='Готово' where status='pending';
      update app_private.assistant_provider_slot set owner_id=null, attempt_id=null, valid_until=null;
      set role service_role`)
    assert.equal(await quota(first), 0)
    await assert.rejects(begin(first, chat, randomUUID(), randomUUID()), /guest_quota_exceeded/)
    await db.exec('reset role')
    await db.query("update app_private.guest_demos set expires_at=now()-interval '1 second' where owner_id=$1", [first])
    await signAs(first, true)
    await assert.rejects(boundary('/tasks', 'GET'), /guest_expired/)
    await db.exec('reset role; set role service_role')
    await assert.rejects(quota(first), /guest_session_unavailable/)
    assert.equal(await quota(second), 20)

    await db.exec('reset role; update app_private.guest_demo_settings set enabled = false')
    await signAs(second, true)
    await assert.rejects(boundary('/tasks', 'GET'), /guest_expired/)
    await assert.rejects(db.exec('select public.initialize_guest_demo()'), /guest_disabled/)
    await db.exec('reset role; set role service_role')
    await assert.rejects(quota(second), /guest_session_unavailable/)
    await db.exec('reset role; update app_private.guest_demo_settings set enabled = true')
    await signAs(second, true)
    await boundary('/tasks', 'GET')

    await db.exec('reset role')
    await db.query("update auth.users set created_at=now()-interval '25 hours' where id in ($1,$2)", [first, student])
    const orphan = randomUUID()
    await db.query("insert into auth.users(id,is_anonymous,created_at) values ($1,true,now()-interval '26 hours')", [orphan])
    const authSession = randomUUID()
    await db.query('insert into auth.sessions values ($1,$2)', [authSession, first])
    await db.query("insert into auth.refresh_tokens values ('fixture', $1)", [authSession])
    await db.query(`insert into app_private.assistant_model_usage
      (owner_id,attempt_id,day,provider,model,reserved_tokens,actual_tokens)
      values ($1,$2,(now() at time zone 'Europe/Moscow')::date,'gigachat','pro',20,18)`, [first, attempt])
    await db.query("update app_private.guest_demos set expires_at=now()+interval '1 hour' where owner_id=$1", [first])
    await signAs(first, true, randomUUID())
    await assert.rejects(boundary('/tasks', 'GET'), /guest_expired/)
    await db.exec('reset role; set role service_role')
    await assert.rejects(quota(first), /guest_session_unavailable/)
    await assert.rejects(db.exec('select app_private.cleanup_expired_guests(1)'), { code: '42501' })
    await db.exec('reset role')

    const clean = async (size = 1) => (await db.query<{ removed: number }>(
      'select app_private.cleanup_expired_guests($1) as removed', [size],
    )).rows[0]?.removed
    assert.equal(await clean(), 0)
    await assert.rejects(clean(201), /invalid_cleanup_batch/)
    await db.exec('update app_private.guest_demo_settings set cleanup_enabled = true')
    await db.query(`update app_private.assistant_provider_slot
      set owner_id=$1,attempt_id=$2,valid_until=now()+interval '1 minute'`, [first, attempt])
    assert.equal(await clean(), 1)
    assert.equal((await db.query('select id from auth.users where id=$1', [orphan])).rows.length, 0)
    assert.equal(await clean(), 0)
    await db.exec("update app_private.assistant_provider_slot set valid_until=now()-interval '1 minute'")
    assert.deepEqual(await Promise.all([clean(), clean()]), [1, 0])
    assert.equal(await clean(), 0)

    assert.deepEqual((await db.query('select id from auth.users order by id')).rows, [{ id: second }, { id: student }])
    const personal = await db.query(`select
      (select count(*)::int from public.profiles where id=$1) as profiles,
      (select count(*)::int from public.tasks where owner_id=$1) as tasks,
      (select count(*)::int from public.chats where owner_id=$1) as chats,
      (select count(*)::int from public.chat_messages where chat_id=$2) as messages,
      (select count(*)::int from auth.sessions where user_id=$1) as sessions,
      (select count(*)::int from auth.refresh_tokens) as tokens,
      (select count(*)::int from app_private.guest_demos where owner_id=$1) as snapshots,
      (select count(*)::int from app_private.assistant_model_usage where owner_id=$1) as personal_usage`,
    [first, chat])
    assert.deepEqual(personal.rows, [{ profiles: 0, tasks: 0, chats: 0, messages: 0, sessions: 0, tokens: 0, snapshots: 0, personal_usage: 0 }])
    assert.deepEqual((await db.query('select tokens::int from app_private.guest_model_usage_rollup')).rows, [{ tokens: 18 }])
    assert.equal((await db.query('select attempts from app_private.assistant_daily_budget')).rows.length, 1)
    const secondAttempt = randomUUID()
    await begin(second, randomUUID(), randomUUID(), secondAttempt)
    await assert.rejects(db.query(
      "select public.begin_assistant_model($1,$2,'gigachat','pro',3,20)", [second, secondAttempt],
    ), /model_quota_exceeded/)
    await signAs(second, true)
    assert.equal((await db.query('select id from public.schedule_calendar')).rows.length, 24)
  } finally {
    await db.close()
  }
})

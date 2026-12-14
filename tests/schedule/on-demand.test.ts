import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import {
  ScheduleError,
  type ScheduleSource,
} from '../../server/schedule/contract.ts'
import { officialArchiveSource } from '../../server/schedule/official-archive.ts'
import { createOnDemandSchedule } from '../../server/schedule/on-demand.ts'
import {
  dailyScheduleCutoff,
  dailyUpdateCounts,
} from '../../server/schedule/daily-sync.ts'
import {
  scheduleSyncInterval,
  startScheduleAutoSync,
} from '../../server/schedule/auto-sync.ts'
import { createAssistantServer } from '../../server/ai/http.ts'

const baseTime = Date.parse('2026-11-30T12:00:00Z')
const owner = '10000000-0000-4000-8000-000000000001'
const peer = '10000000-0000-4000-8000-000000000002'
const another = '10000000-0000-4000-8000-000000000003'
const groupA = '20000000-0000-4000-8000-000000000001'
const groupB = '20000000-0000-4000-8000-000000000002'
const groupC = '20000000-0000-4000-8000-000000000003'
const groupD = '20000000-0000-4000-8000-000000000004'

function reading(title: string, subject: string, session = false) {
  const date = session ? '2027-01-11' : '2026-11-30'
  const slots = {
    '1': [
      {
        df: date,
        dt: date,
        sbj: subject,
        week: '',
        auditories: [],
        shortRooms: [],
      },
    ],
  }
  return {
    isSession: session,
    group: { title, dateFrom: date, dateTo: date, evening: 0 },
    grid: session
      ? { [date]: slots }
      : { '1': slots, '2': {}, '3': {}, '4': {}, '5': {}, '6': {} },
  }
}

test('official archives resolve only the selected group and share cached reads across concurrent requests', async () => {
  const calls: string[] = []
  const source = officialArchiveSource(
    async (url, init) => {
      assert.equal(init?.redirect, 'error')
      assert.equal(new Headers(init.headers).get('referer'), null)
      calls.push(String(url))
      if (String(url).endsWith('semester.json'))
        return Response.json({
          date: '2026-11-30',
          contents: {
            '261-322': reading('261-322', 'Математика'),
            '243-322': reading('243-322', 'Физика'),
          },
        })
      return Response.json({
        date: '2026-11-30',
        contents: [reading('261-322', 'Экзамен', true)],
      })
    },
    () => baseTime,
  )
  const [a, b, exam] = await Promise.all([
    source.read({ group: '261-322', mode: 'regular' }),
    source.read({ group: '243-322', mode: 'regular' }),
    source.read({ group: '261-322', mode: 'session' }),
  ])
  assert.deepEqual(a.payload, {
    ...reading('261-322', 'Математика'),
    status: 'ok',
  })
  assert.deepEqual(b.payload, { ...reading('243-322', 'Физика'), status: 'ok' })
  assert.deepEqual(exam.payload, {
    ...reading('261-322', 'Экзамен', true),
    status: 'ok',
  })
  assert.equal(calls.length, 2)
  await assert.rejects(source.read({ group: '414-414', mode: 'regular' }), {
    code: 'group_schedule_missing',
  })
  assert.equal(calls.length, 2)
})

test('old archives and upstream throttling fail closed', async () => {
  const stale = officialArchiveSource(
    async () => Response.json({ date: '2025-04-30', contents: {} }),
    () => baseTime,
  )
  await assert.rejects(stale.read({ group: '261-322', mode: 'regular' }), {
    code: 'stale_archive',
  })
  let calls = 0
  const limited = officialArchiveSource(
    async () => {
      calls++
      return new Response(null, { status: 429 })
    },
    () => baseTime,
  )
  await assert.rejects(limited.read({ group: '261-322', mode: 'regular' }), {
    code: 'http_429',
  })
  await assert.rejects(limited.read({ group: '243-322', mode: 'regular' }), {
    code: 'http_429',
  })
  assert.equal(calls, 1)
})

for (const status of [500, 503]) {
  test('HTTP ' + status + ' retries once without Retry-After', async () => {
    let attempts = 0
    const unavailable = officialArchiveSource(
      async () => {
        attempts++
        return new Response(null, { status })
      },
      () => baseTime,
    )
    await assert.rejects(
      unavailable.read({ group: '261-322', mode: 'regular' }),
      { code: 'http_' + status },
    )
    assert.equal(attempts, 2)
  })
}

test('HTTP 429 honours source cooldown', async () => {
  let now = baseTime
  let attempts = 0
  const throttled = officialArchiveSource(
    async () => {
      attempts++
      return new Response(null, {
        status: 429,
        headers: { 'Retry-After': '1800' },
      })
    },
    () => now,
  )
  await assert.rejects(throttled.read({ group: '261-322', mode: 'regular' }), {
    code: 'http_429',
    retryAt: baseTime + 1_800_000,
  })
  now += 1_200_000
  await assert.rejects(throttled.read({ group: '243-322', mode: 'regular' }), {
    code: 'http_429',
  })
  assert.equal(attempts, 1)
  now += 600_000
  await assert.rejects(throttled.read({ group: '243-322', mode: 'regular' }), {
    code: 'http_429',
  })
  assert.equal(attempts, 2)
})

test('group authorization, durable lease, last successful snapshot and changed profiles', async () => {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create role supabase_auth_admin; create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    `)
    for (const name of [
      '20261127180000_catalog_and_schedule.sql',
      '20261127180100_student_data.sql',
      '20261127180200_schedule_synchronization.sql',
      '20261130120000_dynamic_schedule_import.sql',
      '20261130130000_schedule_auto_sync.sql',
      '20261205130000_schedule_occurrence_periods.sql',
    ])
      await db.exec(
        await readFile(
          new URL('../../supabase/migrations/' + name, import.meta.url),
          'utf8',
        ),
      )
    await db.query(
      "insert into public.academic_groups(id,code) values ($1,'261-322'),($2,'243-322'),($3,'262-611'),($4,'414-414')",
      [groupA, groupB, groupC, groupD],
    )
    for (const [id, group] of [
      [owner, groupA],
      [peer, groupA],
      [another, groupB],
    ]) {
      await db.query('insert into auth.users values ($1)', [id])
      await db.query(
        "update public.profiles set display_name='Студент',group_id=$2 where id=$1",
        [id, group],
      )
    }

    let now = baseTime
    let outage = false
    let regularOutage = false
    const calls: string[] = []
    let barrier = Promise.withResolvers<void>()
    let entered = Promise.withResolvers<void>()
    let blocked = '261-322'
    const source: ScheduleSource = {
      provenance: 'approved',
      async read({ group, mode }) {
        calls.push(group + ':' + mode)
        if (group === blocked) {
          entered.resolve()
          await barrier.promise
        }
        if (outage || (regularOutage && mode === 'regular'))
          throw new ScheduleError('network_error')
        if (group === '414-414')
          throw new ScheduleError('group_schedule_missing')
        return {
          provenance: 'approved',
          payload: {
            ...reading(group, 'Предмет ' + group, mode === 'session'),
            status: 'ok',
          },
        }
      },
    }
    const pool = {
      async connect() {
        return { query: db.query.bind(db), release() {} }
      },
    }
    const { ensure } = createOnDemandSchedule(pool, source, () => now)
    const separateWorker = createOnDemandSchedule(pool, source, () => now)

    await assert.rejects(ensure(owner, groupB, false), {
      code: 'group_forbidden',
    })
    const first = ensure(owner, groupA, false)
    await entered.promise
    const duplicate = await separateWorker.ensure(peer, groupA, false)
    assert.equal(duplicate.regular.status, 'loading')
    assert.equal(duplicate.session.status, 'loading')
    barrier.resolve()
    assert.equal((await first).session.status, 'available')
    assert.deepEqual(calls, ['261-322:regular', '261-322:session'])
    assert.equal(
      (await ensure(peer, groupA, false)).regular.status,
      'available',
    )
    assert.equal(calls.length, 2)

    assert.equal(
      (await ensure(another, groupB, false)).session.status,
      'available',
    )
    const calendar = async () =>
      (
        await db.query<{ n: number }>(
          'select count(*)::int as n from public.schedule_calendar',
        )
      ).rows[0]?.n
    assert.equal(await calendar(), 4)
    const groupRows = await db.query(
      'select distinct subject_name, source_periods from public.schedule_calendar where group_id=$1 order by source_periods',
      [groupA],
    )
    assert.deepEqual(groupRows.rows, [
      { subject_name: 'Предмет 261-322', source_periods: [] },
      {
        subject_name: 'Предмет 261-322',
        source_periods: [{ from: '2026-11-30', through: '2026-11-30' }],
      },
    ])

    // An explicit check must actually read the source even with fresh data.
    await db.exec(
      'update app_private.schedule_import_jobs set next_attempt_at=clock_timestamp()',
    )
    calls.length = 0
    outage = true
    const freshFailure = await ensure(owner, groupA, true)
    assert.equal(freshFailure.regular.status, 'available')
    assert.equal(freshFailure.regular.sourceUnavailable, true)
    assert.deepEqual(calls, ['261-322:regular', '261-322:session'])
    assert.equal(await calendar(), 4)
    await ensure(peer, groupA, true)
    assert.equal(calls.length, 2) // persisted group cooldown
    now += 8 * 86_400_000
    await db.query(
      `update app_private.schedule_import_jobs set next_attempt_at=clock_timestamp(),
       regular_attempt_at=$1::timestamptz where group_id=$2`,
      [new Date(now - 2 * 86_400_000).toISOString(), groupA],
    )
    calls.length = 0
    const cached = await ensure(owner, groupA, false)
    assert(calls.includes('261-322:regular'))
    const attempts = calls.length
    await ensure(peer, groupA, false)
    assert.equal(calls.length, attempts)
    assert.equal(cached.regular.status, 'stale')
    assert.equal(cached.regular.sourceUnavailable, true)
    assert.equal(await calendar(), 4)

    outage = false
    blocked = '262-611'
    barrier = Promise.withResolvers<void>()
    entered = Promise.withResolvers<void>()
    await db.query('update public.profiles set group_id=$2 where id=$1', [
      another,
      groupC,
    ])
    const switched = ensure(another, groupC, false)
    const denied = assert.rejects(switched, { code: 'group_forbidden' })
    await entered.promise
    await db.query('update public.profiles set group_id=$2 where id=$1', [
      another,
      groupD,
    ])
    barrier.resolve()
    await denied
    assert.equal(await calendar(), 4)
    const empty = await ensure(another, groupD, false)
    assert.equal(empty.regular.status, 'missing')
    assert.equal(empty.session.status, 'missing')
    // A restarted worker sees persisted attempts and only considers groups still used by students.
    const restarted = createOnDemandSchedule(pool, source)
    const signal = new AbortController().signal
    const interval = scheduleSyncInterval()
    const fail = () => assert.fail('background import should not fail')
    await db.query(
      `update app_private.schedule_import_jobs
       set next_attempt_at=clock_timestamp(), regular_attempt_at=clock_timestamp() - interval '7 hours'
       where group_id=$1`,
      [groupA],
    )
    calls.length = 0
    blocked = '261-322'
    barrier = Promise.withResolvers<void>()
    entered = Promise.withResolvers<void>()
    const periodic = restarted.syncDue(interval, signal, fail)
    await entered.promise
    await createOnDemandSchedule(pool, source).syncDue(interval, signal, fail)
    assert.deepEqual(calls, ['261-322:regular'])
    barrier.resolve()
    await periodic
    await restarted.syncDue(interval, signal, fail)
    assert.deepEqual(calls, ['261-322:regular'])
    assert.equal(await calendar(), 4)

    // A regular outage neither erases the last success nor blocks a due session update.
    regularOutage = true
    await db.query(
      `update app_private.schedule_import_jobs set next_attempt_at=clock_timestamp(),
         regular_attempt_at=clock_timestamp() - interval '7 hours',
         session_attempt_at=clock_timestamp() - interval '8 hours'
       where group_id=$1`,
      [groupA],
    )
    const before = await restarted.ensure(owner, groupA, false)
    assert(before.regular.syncedAt && before.session.syncedAt)
    const monitoringCutoff = new Date(
      Math.max(
        Date.parse(before.regular.syncedAt),
        Date.parse(before.session.syncedAt),
      ) + 1,
    ).toISOString()
    await restarted.syncDue(interval, signal, fail)
    const after = await restarted.ensure(owner, groupA, false)
    assert.equal(after.regular.sourceUnavailable, true)
    assert.equal(after.regular.syncedAt, before.regular.syncedAt)
    assert.notEqual(after.session.syncedAt, before.session.syncedAt)
    assert.deepEqual(await dailyUpdateCounts(db, monitoringCutoff), [
      { mode: 'regular', groups: 2, checked: 0 },
      { mode: 'session', groups: 2, checked: 1 },
    ])
    assert.equal(await calendar(), 4)
    assert.deepEqual(calls, [
      '261-322:regular',
      '261-322:regular',
      '261-322:session',
    ])

    const cutoff = dailyScheduleCutoff(Date.now())
    await db.query(
      `update app_private.schedule_import_jobs
         set next_attempt_at = clock_timestamp(), regular_attempt_at = $1::timestamptz,
             session_attempt_at = $1::timestamptz`,
      [cutoff],
    )
    await db.query(
      `update app_private.schedule_import_jobs
         set regular_attempt_at = $2::timestamptz - interval '1 minute'
         where group_id = $1`,
      [groupA, cutoff],
    )
    calls.length = 0
    barrier = Promise.withResolvers<void>()
    entered = Promise.withResolvers<void>()
    const scheduled = restarted.syncDueBefore(cutoff, signal, fail)
    await entered.promise
    assert.equal(await separateWorker.syncDueBefore(cutoff, signal, fail), 0)
    barrier.resolve()
    assert.equal(await scheduled, 1)
    assert.equal(
      await createOnDemandSchedule(pool, source).syncDueBefore(
        cutoff,
        signal,
        fail,
      ),
      0,
    )
    assert.deepEqual(calls, ['261-322:regular'])
    const log = await db.query(
      `select outcome, scope_key, error_code from public.sync_logs
         where group_id = $1 order by finished_at desc limit 1`,
      [groupA],
    )
    assert.deepEqual(log.rows, [
      { outcome: 'failed', scope_key: 'regular', error_code: 'network_error' },
    ])
    const afterFailure = await restarted.ensure(owner, groupA, false)
    assert.equal(afterFailure.regular.syncedAt, before.regular.syncedAt)
    assert.equal(await calendar(), 4)

    await db.exec('set role authenticated')
    await assert.rejects(
      db.query('select * from app_private.schedule_import_jobs'),
      /permission denied/,
    )
  } finally {
    await db.close()
  }
})

test('the scheduler runs on cold start, validates the interval and stops cleanly', async () => {
  assert.equal(scheduleSyncInterval(), 6 * 60 * 60_000)
  assert.equal(scheduleSyncInterval('2'), 2 * 60 * 60_000)
  assert.throws(() => scheduleSyncInterval('0'))
  const entered = Promise.withResolvers<AbortSignal>()
  const stop = startScheduleAutoSync(
    async (interval, signal) => {
      assert.equal(interval, 6 * 60 * 60_000)
      entered.resolve(signal)
      await once(signal, 'abort')
    },
    scheduleSyncInterval(),
    () => assert.fail('scheduler failed'),
  )
  const signal = await entered.promise
  assert.equal(signal.aborted, false)
  await stop()
  assert.equal(signal.aborted, true)
})

test('HTTP schedule import verifies JWT, ignores supplied owners and is independent of AI access', async (t) => {
  const server = createAssistantServer(undefined, new Set(), undefined, {
    async verifyUser(token) {
      return token === 'student.mock.jwt' ? owner : null
    },
    async ensure(id, group, refresh) {
      assert.equal(id, owner)
      assert(group === groupA || group === groupB)
      if (group !== groupA) throw new ScheduleError('group_forbidden')
      assert.equal(refresh, true)
      return {
        regular: { status: 'available' },
        session: { status: 'missing' },
      }
    },
  })
  t.after(() => server.shutdown())
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  assert(address && typeof address !== 'string')
  const url = 'http://127.0.0.1:' + address.port + '/api/schedule/import'
  const request = (token: string, groupId: string) =>
    fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token,
      },
      body: JSON.stringify({ groupId, owner: peer, refresh: true }),
    })
  const anon = await request('', groupA)
  assert.equal(anon.status, 401)
  await anon.body?.cancel()
  const denied = await request('student.mock.jwt', groupB)
  assert.equal(denied.status, 403)
  await denied.body?.cancel()
  const result = await request('student.mock.jwt', groupA)
  assert.equal(result.status, 200)
  assert.equal(result.headers.get('Cache-Control'), 'no-store')
  assert.deepEqual(await result.json(), {
    regular: { status: 'available' },
    session: { status: 'missing' },
  })
})

import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { PGlite } from '@electric-sql/pglite'
import {
  list,
  object,
  ScheduleError,
  type Scope,
  type ScheduleSource,
} from '../../server/schedule/contract.ts'
import { normalizeSchedule } from '../../server/schedule/normalize.ts'
import { PgScheduleStore } from '../../server/schedule/pg-store.ts'
import {
  detectMissingLessonSignals,
  synchronizeSchedule,
} from '../../server/schedule/synchronize.ts'
import { fixtureSource } from '../../server/schedule/university-source.ts'

const scope: Scope = {
  group: '261-322',
  mode: 'regular',
  periodStart: '2026-09-14',
  periodEnd: '2027-01-11',
}
const source = fixtureSource()

test('pairs a unique disappeared lesson with a possible replacement', async () => {
  const snapshot = normalizeSchedule(
    await source.read(scope),
    scope.group,
    scope.mode,
  )
  const lesson = snapshot.lessons[0]!
  const replacement = { ...lesson, startsAt: '2026-09-14T11:00:00Z' }
  assert.deepEqual(
    detectMissingLessonSignals([{ id: 'lesson', lesson }], [replacement]).get(
      'lesson',
    ),
    {
      kind: 'possible_reschedule',
      replacement,
    },
  )
})

async function checkedDatabase() {
  const db = await PGlite.create()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create role supabase_auth_admin;
      create schema auth;
      create table auth.users (id uuid primary key, email text);
      grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
      grant insert on auth.users to supabase_auth_admin;
      create function auth.uid() returns uuid language sql stable as $$
        select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
      $$;
    `)
    for (const name of [
      '20261127180000_catalog_and_schedule.sql',
      '20261127180100_student_data.sql',
      '20261127180200_schedule_synchronization.sql',
    ]) {
      await db.exec(
        await readFile(
          new URL('../../supabase/migrations/' + name, import.meta.url),
          'utf8',
        ),
      )
    }
    await db.exec(
      await readFile(
        new URL('../../supabase/seed.sql', import.meta.url),
        'utf8',
      ),
    )
    await db.exec(
      await readFile(
        new URL('../../supabase/checks/foundation.sql', import.meta.url),
        'utf8',
      ),
    )
    return db
  } catch (error) {
    await db.close()
    throw error
  }
}

function modified(
  edit: (root: Record<string, unknown>) => void,
): ScheduleSource {
  return {
    provenance: 'fixture',
    async read(request) {
      const reading = await source.read(request)
      edit(object(reading.payload))
      return reading
    },
  }
}

test('periods-only backfill preserves the confirmed lesson IDs and rejects a different snapshot', async () => {
  const db = await checkedDatabase()
  try {
    const snapshot = {
      ...normalizeSchedule(await source.read(scope), scope.group, scope.mode),
      provenance: 'approved' as const,
    }
    const original = new PgScheduleStore(db)
    const legacy = {
      ...snapshot,
      lessons: snapshot.lessons.map((lesson) => ({
        ...lesson,
        sourcePeriod: undefined,
      })),
    }
    assert.equal(
      (await original.publish(scope, legacy, await original.start())).status,
      'published',
    )
    await db.exec(
      "update public.schedule_scope_lessons set payload=payload || jsonb_build_object('editorial', true)",
    )
    const ids = () =>
      db.query<{ lesson_id: string }>(
        'select lesson_id from public.schedule_scope_lessons order by lesson_id',
      )
    const before = (await ids()).rows
    const store = new PgScheduleStore(db, true)
    const missing = await store.publish(
      scope,
      { ...snapshot, lessons: snapshot.lessons.slice(1) },
      await store.start(),
    )
    assert.equal(missing.code, 'period_backfill_fingerprint_mismatch')
    for (let attempt = 0; attempt < 2; attempt++) {
      const updated = await store.publish(scope, snapshot, await store.start())
      assert.equal(updated.status, 'published')
      assert.equal(updated.added + updated.changed + updated.missing, 0)
    }
    assert.deepEqual((await ids()).rows, before)
    const metadata = await db.query(
      "select count(*)::int as n from public.schedule_scope_lessons where payload ? 'sourcePeriod' and payload->>'editorial'='true'",
    )
    assert.deepEqual(metadata.rows, [{ n: snapshot.lessons.length }])
  } finally {
    await db.close()
  }
})

test('migration and transactional importer preserve last success, detect changes and isolate fixtures', async () => {
  const db = await checkedDatabase()
  try {
    const store = new PgScheduleStore(db)
    const run = (adapter = source) => synchronizeSchedule(store, adapter, scope)
    const count = async (table: string) =>
      (
        await db.query<{ n: number }>(
          'select count(*)::int as n from public.' + table,
        )
      ).rows[0]?.n
    const readScope = async () =>
      (
        await db.query<{ last_synced_at: string; last_changed_at: string }>(
          'select last_synced_at::text, last_changed_at::text from public.schedule_sync_scopes',
        )
      ).rows[0]
    const lessonIds = async () =>
      (
        await db.query<{ id: string }>(
          "select id from public.schedule_lessons where source_fingerprint like 'v1:%' order by id",
        )
      ).rows.map(({ id }) => id)

    assert.equal((await run()).added, 14)
    const first = await readScope()
    assert.ok(first)
    assert.equal(await count('schedule_lessons'), 16)
    assert.equal(await count('schedule_scope_lessons'), 14)
    assert.equal(await count('teachers'), 6)
    assert.equal(await count('schedule_lesson_teachers'), 38)
    assert.equal(await count('schedule_lesson_rooms'), 38)
    const ids = await lessonIds()

    const repeated = await run()
    assert.equal(repeated.added, 0)
    assert.equal(repeated.changed, 0)
    assert.deepEqual(await lessonIds(), ids)
    assert.equal((await readScope())?.last_changed_at, first.last_changed_at)
    assert.ok((await readScope())!.last_synced_at >= first.last_synced_at)

    const changedSource = modified((raw) => {
      const grid = object(raw.grid)
      object(list(object(grid['4'])['1'])[0]).type = 'Лаб. работа'
    })
    const changed = await run(changedSource)
    assert.equal(changed.status, 'published')
    assert.equal(changed.changed, 6)
    assert.deepEqual(await lessonIds(), ids)
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int as n from public.schedule_lesson_changes where kind='changed'",
        )
      ).rows[0]?.n,
      6,
    )
    const successfulScope = await readScope()
    const rejectedTeacher = await run(
      modified((raw) => {
        const grid = object(raw.grid)
        const lesson = object(list(object(grid['1'])['1'])[0])
        object(list(lesson.teachers)[0]).name = 'Иное имя'
      }),
    )
    assert.equal(rejectedTeacher.code, 'teacher_identity_conflict')
    assert.deepEqual(await readScope(), successfulScope)
    assert.deepEqual(await lessonIds(), ids)
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int as n from public.schedule_lesson_changes where kind='changed'",
        )
      ).rows[0]?.n,
      6,
    )
    const missing = await run(
      modified((raw) => {
        delete object(raw.grid)['4']
      }),
    )
    assert.equal(missing.status, 'held')
    assert.equal(missing.missing, 6)
    assert.equal(missing.code, 'missing_unverified')
    assert.deepEqual(
      (
        await db.query(
          "select distinct new_values from public.schedule_lesson_changes where kind='source_missing'",
        )
      ).rows,
      [
        {
          new_values: {
            candidateKind: 'possible_cancellation',
            confirmed: false,
          },
        },
      ],
    )

    const moved = await run(
      modified((raw) => {
        const slots = object(object(raw.grid)['4'])
        slots['2'] = slots['1']
        delete slots['1']
      }),
    )
    assert.equal(moved.code, 'ambiguous_change')
    const ambiguous = await db.query(
      "select 1 from public.schedule_lesson_changes where kind='source_missing' and new_values->>'candidateKind'='unresolved'",
    )
    assert.ok(ambiguous.rows.length)

    const incomplete = await run(
      modified((raw) => {
        delete object(raw.group).dateTo
      }),
    )
    assert.equal(incomplete.status, 'held')
    const unavailable = await run({
      provenance: 'fixture',
      async read() {
        throw new ScheduleError('network_timeout')
      },
    })
    assert.equal(unavailable.code, 'network_timeout')
    assert.deepEqual(await readScope(), successfulScope)
    assert.deepEqual(await lessonIds(), ids)
    assert.equal(await count('schedule_calendar'), 0)
    assert.equal(await count('demo_schedule'), 16)
    assert.equal(await count('official_schedule'), 0)
    assert.ok(
      (
        await db.query<{ protected: boolean }>(
          "select not has_column_privilege('authenticated','public.schedule_scope_lessons','payload','SELECT') as protected",
        )
      ).rows[0]?.protected,
    )
    await db.exec('set role authenticated')
    assert.equal(await count('schedule_calendar'), 0)
    assert.equal(await count('schedule_sync_scopes'), 0)
    await db.exec('reset role; set role anon')
    await assert.rejects(count('schedule_calendar'), /permission denied/)
    await db.exec('reset role')

    const older = await store.start()
    await new Promise((resolve) => setTimeout(resolve, 3))
    await run(changedSource)
    const oldPayload = normalizeSchedule(
      await source.read(scope),
      scope.group,
      scope.mode,
    )
    const stale = await store.publish(scope, oldPayload, older)
    assert.equal(stale.code, 'stale_attempt')
    assert.deepEqual(await lessonIds(), ids)
  } finally {
    await db.close()
  }
})

test('overlapping modes share exact occurrences and hold a unilateral edit', async () => {
  const db = await checkedDatabase()
  try {
    const store = new PgScheduleStore(db)
    assert.equal((await synchronizeSchedule(store, source, scope)).added, 14)
    const weekly = await source.read(scope)
    const monday = object(
      list(object(object(object(weekly.payload).grid)['1'])['1'])[0],
    )
    const sessionScope: Scope = {
      group: scope.group,
      mode: 'session',
      periodStart: '2026-09-14',
      periodEnd: '2026-09-15',
    }
    const sessionSource = modified((raw) => {
      raw.isSession = true
      object(raw.group).dateTo = '2026-09-14'
      raw.grid = { '2026-09-14': { '1': [{ ...monday, dt: '2026-09-14' }] } }
    })
    // Read the original weekly fixture to create a deliberately overlapping test response.
    const fromWeekly: ScheduleSource = {
      provenance: 'fixture',
      read: () => sessionSource.read(scope),
    }
    const same = await synchronizeSchedule(store, fromWeekly, sessionScope)
    assert.equal(same.status, 'published')
    assert.equal(same.added, 0)
    const references = await db.query<{ rows: number; lessons: number }>(
      'select count(*)::int as rows, count(distinct lesson_id)::int as lessons from public.schedule_scope_lessons',
    )
    assert.deepEqual(references.rows[0], { rows: 15, lessons: 14 })
    const unilateral = await synchronizeSchedule(
      store,
      modified((raw) => {
        const lesson = object(list(object(object(raw.grid)['1'])['1'])[0])
        lesson.type = 'Практика'
      }),
      scope,
    )
    assert.equal(unilateral.code, 'shared_lesson_change')
  } finally {
    await db.close()
  }
})

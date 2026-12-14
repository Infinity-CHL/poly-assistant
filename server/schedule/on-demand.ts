import { randomUUID } from 'node:crypto'
import { addCalendarDays } from '../../src/shared/lib/moscow-date.ts'
import { moscowDay } from '../../src/shared/lib/student-date.ts'
import {
  scheduleImportModes,
  type GroupScheduleStatus,
} from '../../src/shared/lib/schedule-import.ts'
import {
  ScheduleError,
  groupCode,
  type ScheduleMode,
  type ScheduleSource,
} from './contract.ts'
import { normalizeSchedule } from './normalize.ts'
import { PgScheduleStore, type SqlConnection } from './pg-store.ts'

type Outcome = 'missing' | 'unavailable'
type Outcomes = Partial<Record<ScheduleMode, Outcome>>
type Published = {
  mode: ScheduleMode
  synced_at: string
  changed_at: string
  period_start: string
  period_end: string
}
type Job = {
  active: boolean
  results: Outcomes
  regular_attempt_at: string | null
  session_attempt_at: string | null
}
type Request = { userId: string; refresh: boolean } | { before: string }

const attemptColumn = {
  regular: 'regular_attempt_at',
  session: 'session_attempt_at',
} as const

type Connection = SqlConnection & { release(): void }

export function createOnDemandSchedule(
  pool: { connect(): Promise<Connection> },
  source: ScheduleSource,
  now = Date.now,
) {
  if (source.provenance !== 'approved')
    throw new ScheduleError('unapproved_source')

  // One shared import per group in PostgreSQL, with a small local worker limit.
  let running = 0

  async function resolveGroup(
    db: SqlConnection,
    userId: string | null,
    groupId: string,
  ) {
    const { rows } = await db.query<{ code: string }>(
      `select g.code from public.profiles p join public.academic_groups g on g.id = p.group_id
       where ($1::uuid is null or p.id = $1) and p.group_id = $2
         and g.code not like 'DEMO-%' and g.code not like 'FIXTURE-%' limit 1`,
      [userId, groupId],
    )
    if (!rows[0]) throw new ScheduleError('group_forbidden')
    return groupCode(rows[0].code)
  }

  async function snapshot(db: SqlConnection, groupId: string) {
    const result = await db.query<Published>(
      `select distinct on (scope.mode) scope.mode, scope.last_synced_at::text as synced_at, scope.last_changed_at::text as changed_at, scope.period_start::text, scope.period_end::text
        from public.schedule_sync_scopes scope join public.data_sources d on d.id = scope.data_source_id
        where scope.group_id = $1 and not d.is_demo
        order by scope.mode, scope.period_end desc, scope.last_synced_at desc`,
      [groupId],
    )
    return new Map(result.rows.map((row) => [row.mode, row]))
  }

  async function currentJob(db: SqlConnection, groupId: string) {
    const job = await db.query<Job>(
      `select coalesce(lease_until > clock_timestamp(), false) as active, results,
              regular_attempt_at::text, session_attempt_at::text
       from app_private.schedule_import_jobs where group_id = $1`,
      [groupId],
    )
    return job.rows[0]
  }

  function stale(row: Published) {
    return (
      row.period_end <= moscowDay(new Date(now())) ||
      now() - Date.parse(row.synced_at) > 7 * 86_400_000
    )
  }

  function present(
    rows: Map<ScheduleMode, Published>,
    outcomes: Outcomes,
    waiting: ScheduleMode[],
  ) {
    const state = {} as GroupScheduleStatus
    for (const mode of scheduleImportModes) {
      const row = rows.get(mode)
      state[mode] = waiting.includes(mode)
        ? {
            status: 'loading',
            syncedAt: row?.synced_at,
            changedAt: row?.changed_at,
          }
        : row
          ? {
              status: stale(row) ? 'stale' : 'available',
              syncedAt: row.synced_at,
              changedAt: row.changed_at,
              sourceUnavailable: outcomes[mode] === 'unavailable',
            }
          : { status: outcomes[mode] ?? 'missing' }
    }
    return state
  }

  async function run(groupId: string, request: Request, signal?: AbortSignal) {
    const userId = 'userId' in request ? request.userId : null
    function periodicDue(mode: ScheduleMode, job: Partial<Job> | undefined) {
      if (!('before' in request)) return false
      const attempt = job?.[attemptColumn[mode]]
      return !attempt || Date.parse(attempt) < Date.parse(request.before)
    }
    const db = await pool.connect()
    try {
      const code = await resolveGroup(db, userId, groupId)
      const rows = await snapshot(db, groupId)
      const job = await currentJob(db, groupId)
      const wanted = scheduleImportModes.filter((mode) => {
        if ('before' in request) return periodicDue(mode, job)
        const published = rows.get(mode)
        if (!published || request.refresh) return true
        // The persisted lease/cooldown still applies. Avoid re-reading an
        // unavailable or expired source on every page visit: one automatic
        // stale-snapshot check per mode per day, in addition to manual checks.
        const attemptedAt = job?.[attemptColumn[mode]]
        return (
          stale(published) &&
          (!attemptedAt || now() - Date.parse(attemptedAt) >= 24 * 60 * 60_000)
        )
      })
      if (!wanted.length || job?.active || running >= 2)
        return present(
          rows,
          job?.results ?? {},
          job?.active || running >= 2 ? wanted : [],
        )

      running++
      try {
        const lease = randomUUID()
        const claim = await db.query<Omit<Job, 'active'>>(
          `insert into app_private.schedule_import_jobs as jobs (group_id, lease_id, lease_until, next_attempt_at)
           select $1, $2, clock_timestamp() + interval '2 minutes', clock_timestamp() + interval '15 minutes'
           where exists (select 1 from public.profiles where ($3::uuid is null or id = $3) and group_id = $1)
           on conflict (group_id) do update set lease_id = excluded.lease_id,
             lease_until = excluded.lease_until, next_attempt_at = excluded.next_attempt_at
             where (jobs.lease_until is null or jobs.lease_until <= clock_timestamp())
               and jobs.next_attempt_at <= clock_timestamp()
           returning results, regular_attempt_at::text, session_attempt_at::text`,
          [groupId, lease, userId],
        )
        if (!claim.rows[0]) {
          await resolveGroup(db, userId, groupId)
          const latest = await currentJob(db, groupId)
          const updated = await snapshot(db, groupId)
          return present(
            updated,
            latest?.results ?? {},
            latest?.active ? wanted.filter((mode) => !updated.has(mode)) : [],
          )
        }

        const outcomes = { ...claim.rows[0].results }
        try {
          const store = new PgScheduleStore(db)
          for (const mode of wanted) {
            if (signal?.aborted) break
            if ('before' in request && !periodicDue(mode, claim.rows[0]))
              continue
            const startedAt = await store.start()
            let schedule
            let failure: ScheduleError | undefined
            try {
              schedule = normalizeSchedule(
                await source.read({ group: code, mode }),
                code,
                mode,
              )
            } catch (error) {
              if (signal?.aborted) break
              failure =
                error instanceof ScheduleError
                  ? error
                  : new ScheduleError('source_unavailable')
              outcomes[mode] = [
                'group_schedule_missing',
                'empty_schedule',
              ].includes(failure.code)
                ? 'missing'
                : 'unavailable'
            }
            if (signal?.aborted) break
            await resolveGroup(db, userId, groupId)
            const { rows: periods } = await db.query<{ valid: boolean }>(
              'select exists(select 1 from app_private.schedule_import_jobs where group_id=$1 and lease_id=$2 and lease_until > clock_timestamp()) as valid',
              [groupId, lease],
            )
            if (!periods[0]?.valid)
              throw new ScheduleError('import_lease_expired')
            if (failure) {
              const previous = rows.get(mode)
              const today = moscowDay(new Date(now()))
              await store.fail(
                {
                  group: code,
                  mode,
                  periodStart: previous?.period_start ?? today,
                  periodEnd: previous?.period_end ?? addCalendarDays(today, 1),
                },
                source.provenance,
                startedAt,
                failure.code,
              )
            } else if (schedule) {
              const published = await store.publish(
                {
                  group: code,
                  mode,
                  periodStart: schedule.periodStart,
                  periodEnd: schedule.periodEnd,
                },
                schedule,
                startedAt,
              )
              if (published.status === 'published') delete outcomes[mode]
              else outcomes[mode] = 'unavailable'
            }
            await db.query(
              `update app_private.schedule_import_jobs
               set ${attemptColumn[mode]}=clock_timestamp(), results=$3::jsonb,
                 next_attempt_at=greatest(next_attempt_at, $4::timestamptz)
               where group_id=$1 and lease_id=$2`,
              [
                groupId,
                lease,
                JSON.stringify(outcomes),
                failure?.retryAt
                  ? new Date(failure.retryAt).toISOString()
                  : null,
              ],
            )
          }
        } finally {
          await db.query(
            `update app_private.schedule_import_jobs set lease_id=null, lease_until=null
             where group_id=$1 and lease_id=$2`,
            [groupId, lease],
          )
        }

        await resolveGroup(db, userId, groupId)
        return present(await snapshot(db, groupId), outcomes, [])
      } finally {
        running--
      }
    } finally {
      db.release()
    }
  }

  async function syncDueBefore(
    before: string,
    signal: AbortSignal,
    onError: () => void,
  ) {
    const db = await pool.connect()
    let groups: { id: string }[]
    try {
      const result = await db.query<{ id: string }>(
        `select g.id
           from (select distinct group_id from public.profiles where group_id is not null) p
           join public.academic_groups g on g.id = p.group_id
           left join app_private.schedule_import_jobs j on j.group_id = g.id
           where g.code not like 'DEMO-%' and g.code not like 'FIXTURE-%'
             and (j.lease_until is null or j.lease_until <= clock_timestamp())
             and (j.next_attempt_at is null or j.next_attempt_at <= clock_timestamp())
             and (j.regular_attempt_at is null or j.session_attempt_at is null
               or least(j.regular_attempt_at, j.session_attempt_at)
                 < $1::timestamptz)
           order by (j.regular_attempt_at is not null and j.session_attempt_at is not null),
                    least(j.regular_attempt_at, j.session_attempt_at) nulls first, g.id
           limit 25`,
        [before],
      )
      groups = result.rows
    } finally {
      db.release()
    }
    for (const { id } of groups) {
      if (signal.aborted) break
      try {
        await run(id, { before }, signal)
      } catch (error) {
        if (!(
          error instanceof ScheduleError && error.code === 'group_forbidden'
        ))
          onError()
      }
    }
    return groups.length
  }

  return {
    ensure: (userId: string, groupId: string, refresh: boolean) =>
      run(groupId, { userId, refresh }),
    syncDue: async (
      intervalMs: number,
      signal: AbortSignal,
      onError: () => void,
    ) => {
      await syncDueBefore(
        new Date(now() - intervalMs).toISOString(),
        signal,
        onError,
      )
    },
    syncDueBefore,
  }
}
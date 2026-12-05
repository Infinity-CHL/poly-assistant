import {
  ScheduleError,
  requireSchedule,
  type Provenance,
  type Scope,
} from './contract.ts'
import type { Lesson, Location, NormalizedSchedule } from './normalize.ts'
import {
  compareSchedule,
  type ScheduleStore,
  detectMissingLessonSignals,
  type StoredLesson,
  type SyncResult,
} from './synchronize.ts'

export interface SqlConnection {
  query<Row extends Record<string, unknown>>(
    sql: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>
}

interface Target {
  sourceId: string
  groupId: string
}

const upstream = 'https://rasp.dmami.ru/'
const sourceCodes = {
  approved: 'mospolytech-manual',
  fixture: 'schedule-fixture',
} as const

type IdRow = { id: string }

function historyValues(lesson: Lesson | null) {
  if (!lesson) return {}
  return {
    fingerprint: lesson.fingerprint,
    type: lesson.type,
    subject: lesson.subject,
    startsAt: lesson.startsAt,
    endsAt: lesson.endsAt,
    places: lesson.locations.map(({ label }) => label),
    teacherCount: lesson.teachers.length,
  }
}

export class PgScheduleStore implements ScheduleStore {
  private readonly db: SqlConnection
  private readonly periodsOnly: boolean

  // Use one dedicated connection per run. Cross-connection serialization happens in PostgreSQL.
  constructor(db: SqlConnection, periodsOnly = false) {
    this.db = db
    this.periodsOnly = periodsOnly
  }

  private async one<Row extends Record<string, unknown>>(
    sql: string,
    values?: unknown[],
  ) {
    const result = await this.db.query<Row>(sql, values)
    const row = result.rows[0]
    requireSchedule(row, 'database_row_missing')
    return row
  }

  async start() {
    const { started_at } = await this.one<{ started_at: string }>(
      'select clock_timestamp()::text as started_at',
    )
    return started_at
  }

  private async transaction<T>(work: () => Promise<T>): Promise<T> {
    await this.db.query('begin')
    try {
      const result = await work()
      await this.db.query('commit')
      return result
    } catch (error) {
      await this.db.query('rollback')
      throw error
    }
  }

  private async target(scope: Scope, provenance: Provenance): Promise<Target> {
    const sourceCode = sourceCodes[provenance]
    const demo = provenance === 'fixture'
    const groupCode = demo ? 'FIXTURE-' + scope.group : scope.group
    requireSchedule(
      demo || !scope.group.startsWith('FIXTURE-'),
      'fixture_group_reserved',
    )
    await this.db.query(
      'select pg_advisory_xact_lock(hashtextextended($1, 0))',
      [sourceCode + ':' + groupCode],
    )
    if (!this.periodsOnly)
      await this.db.query(
        'insert into public.data_sources (code, name, source_type, source_url) values ($1,$2,$3,$4) on conflict (code) do nothing',
        [
          sourceCode,
          demo
            ? 'ДЕМО · Фикстуры расписания'
            : 'Московский Политех · согласованная выгрузка',
          demo ? 'demo_seed' : 'university_schedule',
          demo ? null : upstream,
        ],
      )
    const source = await this.one<IdRow & { is_demo: boolean }>(
      'select id, is_demo from public.data_sources where code=$1',
      [sourceCode],
    )
    requireSchedule(source.is_demo === demo, 'source_classification_conflict')
    if (!this.periodsOnly)
      await this.db.query(
        'insert into public.academic_groups (code) values ($1) on conflict (code) do nothing',
        [groupCode],
      )
    const group = await this.one<IdRow>(
      'select id from public.academic_groups where code=$1',
      [groupCode],
    )
    return { sourceId: source.id, groupId: group.id }
  }

  private async log(
    target: Target,
    scope: Scope,
    startedAt: string,
    received: number,
    added: number,
    changed: number,
    code?: string,
  ) {
    return this.one<IdRow>(
      `insert into public.sync_logs
        (data_source_id, group_id, scope_key, period_start, period_end, started_at,
         finished_at, outcome, received_count, inserted_count, updated_count, error_code)
       values ($1,$2,$3,$4,$5,$6,clock_timestamp(),$7,$8,$9,$10,$11) returning id`,
      [
        target.sourceId,
        target.groupId,
        scope.mode,
        scope.periodStart,
        scope.periodEnd,
        startedAt,
        code ? 'failed' : 'succeeded',
        received,
        added,
        changed,
        code ?? null,
      ],
    )
  }

  async fail(
    scope: Scope,
    provenance: Provenance,
    startedAt: string,
    code: string,
  ) {
    await this.transaction(async () => {
      const target = await this.target(scope, provenance)
      await this.log(target, scope, startedAt, 0, 0, 0, code)
    })
  }

  async publish(
    scope: Scope,
    source: NormalizedSchedule,
    startedAt: string,
  ): Promise<SyncResult> {
    if (this.periodsOnly)
      requireSchedule(
        source.gridShape === 'weekly' &&
          scope.mode === 'regular' &&
          source.provenance === 'approved' &&
          source.lessons.every((lesson) => lesson.sourcePeriod),
        'period_backfill_requires_weekly_source',
      )
    return this.transaction(async () => {
      const target = await this.target(scope, source.provenance)
      const keys = [
        target.sourceId,
        target.groupId,
        scope.mode,
        scope.periodStart,
        scope.periodEnd,
      ]
      const summary = {
        received: source.inputCount,
        occurrences: source.lessons.length,
        added: 0,
        changed: 0,
        missing: 0,
      }
      const hold = async (
        code: string,
        missing: StoredLesson[] = [],
        added: Lesson[] = [],
      ): Promise<SyncResult> => {
        const log = await this.log(
          target,
          scope,
          startedAt,
          source.inputCount,
          0,
          0,
          code,
        )
        const signals = detectMissingLessonSignals(missing, added)
        for (const entry of missing) {
          const signal = signals.get(entry.id)
          await this.history(
            target,
            log.id,
            entry.id,
            'source_missing',
            entry.lesson,
            signal?.kind === 'possible_reschedule' ? signal.replacement : null,
            signal?.kind,
          )
        }
        return { status: 'held', code, ...summary, missing: missing.length }
      }

      const meta = await this.one<{ stale: boolean; overlapping: boolean }>(
        `select
           coalesce(bool_or(last_started_at >= $6::timestamptz), false) as stale,
           coalesce(bool_or(mode=$3 and period_start < $5::date and period_end > $4::date
             and (period_start <> $4::date or period_end <> $5::date)), false) as overlapping
         from public.schedule_sync_scopes where data_source_id=$1 and group_id=$2`,
        [...keys, startedAt],
      )
      if (meta.stale) return hold('stale_attempt')
      if (meta.overlapping) return hold('overlapping_period')

      const prior = await this.db.query<{ id: string; payload: Lesson }>(
        `select member.lesson_id as id, member.payload
         from public.schedule_scope_lessons as member
         join public.schedule_sync_scopes as scope on scope.id=member.scope_id
         where scope.data_source_id=$1 and scope.group_id=$2 and scope.mode=$3
           and scope.period_start=$4 and scope.period_end=$5`,
        keys,
      )
      const changes = compareSchedule(
        prior.rows.map(({ id, payload }) => ({ id, lesson: payload })),
        source.lessons,
      )
      if (
        this.periodsOnly &&
        (changes.missing.length ||
          changes.added.length ||
          changes.edits.length ||
          prior.rows.length !== source.lessons.length)
      ) {
        return hold('period_backfill_fingerprint_mismatch')
      }
      if (changes.missing.length) {
        return hold(
          changes.ambiguous ? 'ambiguous_change' : 'missing_unverified',
          changes.missing,
          changes.added,
        )
      }

      const editedIds = changes.edits.map(({ before }) => before.id)
      if (editedIds.length) {
        const shared = await this.db.query(
          `select lesson_id from public.schedule_scope_lessons where lesson_id=any($1::uuid[])
           group by lesson_id having count(*) > 1`,
          [editedIds],
        )
        if (shared.rows.length) return hold('shared_lesson_change')
      }

      const now = await this.start()
      const inserted = new Map<string, string>()
      let added = 0
      for (const lesson of changes.added) {
        const saved = await this.insertLesson(
          target,
          lesson,
          source.provenance,
          now,
        )
        inserted.set(lesson.fingerprint, saved.id)
        if (saved.created) added++
      }

      const log = await this.log(
        target,
        scope,
        startedAt,
        source.inputCount,
        added,
        changes.edits.length,
      )
      for (const { before, after } of changes.edits) {
        await this.updateLesson(target, before.id, after, now)
        await this.history(
          target,
          log.id,
          before.id,
          'changed',
          before.lesson,
          after,
        )
      }

      const current = await this.one<IdRow>(
        `insert into public.schedule_sync_scopes
           (data_source_id,group_id,mode,period_start,period_end,grid_shape,bell_profile,
            last_started_at,last_synced_at,last_changed_at,occurrence_count)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10)
         on conflict (data_source_id,group_id,mode,period_start,period_end)
         do update set grid_shape=excluded.grid_shape,bell_profile=excluded.bell_profile,
           last_started_at=excluded.last_started_at,last_synced_at=excluded.last_synced_at,
           last_changed_at=case when $11::boolean then excluded.last_changed_at
             else schedule_sync_scopes.last_changed_at end,
           occurrence_count=excluded.occurrence_count
         returning id`,
        [
          ...keys,
          source.gridShape,
          source.profile,
          startedAt,
          now,
          source.lessons.length,
          changes.added.length + changes.edits.length > 0,
        ],
      )

      for (const { before, after } of changes.edits)
        inserted.set(after.fingerprint, before.id)
      for (const { id, lesson } of changes.unchanged)
        inserted.set(lesson.fingerprint, id)
      for (const lesson of source.lessons) {
        const id = inserted.get(lesson.fingerprint)
        requireSchedule(id, 'database_lesson_missing')
        if (this.periodsOnly) {
          await this.db.query(
            `update public.schedule_scope_lessons
             set payload = jsonb_set(payload, '{sourcePeriod}', $3::jsonb)
             where scope_id=$1 and lesson_id=$2 and payload->'sourcePeriod' is distinct from $3::jsonb`,
            [current.id, id, lesson.sourcePeriod],
          )
          continue
        }
        await this.db.query(
          `insert into public.schedule_scope_lessons (scope_id,lesson_id,data_source_id,group_id,payload)
           values ($1,$2,$3,$4,$5) on conflict (scope_id,lesson_id)
           do update set payload=excluded.payload where schedule_scope_lessons.payload<>excluded.payload`,
          [current.id, id, target.sourceId, target.groupId, lesson],
        )
      }
      return {
        status: 'published',
        ...summary,
        added,
        changed: changes.edits.length,
      }
    })
  }

  private async subjectId(name: string) {
    await this.db.query(
      'insert into public.subjects(name) values ($1) on conflict (name) do nothing',
      [name],
    )
    return (
      await this.one<IdRow>('select id from public.subjects where name=$1', [
        name,
      ])
    ).id
  }

  private async roomId(location: Location) {
    if (!location.buildingCode || !location.roomCode) return null
    const { rows } = await this.db.query<IdRow>(
      `select room.id from public.rooms as room join public.buildings as building on building.id=room.building_id
       where upper(building.code)=$1 and upper(room.code) in ($2,$3) limit 2`,
      [location.buildingCode, location.roomCode, location.label],
    )
    return rows.length === 1 ? (rows[0]?.id ?? null) : null
  }

  private async lessonValues(lesson: Lesson) {
    const places = await Promise.all(
      lesson.locations.map(async (place) => ({
        ...place,
        roomId: await this.roomId(place),
      })),
    )
    const primaryRoom = places.length === 1 ? (places[0]?.roomId ?? null) : null
    const label = places.map((place) => place.label).join(', ') || null
    const subject = await this.subjectId(lesson.subject)
    return {
      places,
      columns: [subject, primaryRoom, label, lesson.teacherLabel, lesson.type],
    }
  }

  private async insertLesson(
    target: Target,
    lesson: Lesson,
    provenance: Provenance,
    now: string,
  ) {
    const existing = await this.db.query<IdRow>(
      `select id from public.schedule_lessons
       where data_source_id=$1 and group_id=$2 and source_fingerprint=$3 and external_id is null`,
      [target.sourceId, target.groupId, lesson.fingerprint],
    )
    if (existing.rows[0]) return { id: existing.rows[0].id, created: false }
    const { places, columns } = await this.lessonValues(lesson)
    const row = await this.one<IdRow>(
      `insert into public.schedule_lessons
         (data_source_id,group_id,source_fingerprint,subject_id,room_id,location_label,teacher_name,
          lesson_type,starts_at,ends_at,synced_at,published_at,source_url)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12) returning id`,
      [
        target.sourceId,
        target.groupId,
        lesson.fingerprint,
        ...columns,
        lesson.startsAt,
        lesson.endsAt,
        now,
        provenance === 'approved' ? upstream : null,
      ],
    )
    await this.children(target, row.id, lesson, places)
    return { id: row.id, created: true }
  }

  private async updateLesson(
    target: Target,
    id: string,
    lesson: Lesson,
    now: string,
  ) {
    const { places, columns } = await this.lessonValues(lesson)
    const result = await this.db.query<IdRow>(
      `update public.schedule_lessons
       set source_fingerprint=$2,subject_id=$3,room_id=$4,location_label=$5,teacher_name=$6,
           lesson_type=$7,starts_at=$8,ends_at=$9,synced_at=$10
       where id=$1 and status='scheduled' and audience='unknown' returning id`,
      [id, lesson.fingerprint, ...columns, lesson.startsAt, lesson.endsAt, now],
    )
    if (!result.rows.length) throw new ScheduleError('lesson_requires_review')
    await this.db.query(
      'delete from public.schedule_lesson_teachers where lesson_id=$1',
      [id],
    )
    await this.db.query(
      'delete from public.schedule_lesson_rooms where lesson_id=$1',
      [id],
    )
    await this.children(target, id, lesson, places)
  }

  private async children(
    target: Target,
    id: string,
    lesson: Lesson,
    places: (Location & { roomId: string | null })[],
  ) {
    for (const teacher of lesson.teachers) {
      await this.db.query(
        `insert into public.teachers (data_source_id,external_id,name) values ($1,$2,$3)
         on conflict (data_source_id,external_id) do nothing`,
        [target.sourceId, teacher.externalId, teacher.name],
      )
      const row = await this.one<IdRow & { name: string }>(
        'select id, name from public.teachers where data_source_id=$1 and external_id=$2',
        [target.sourceId, teacher.externalId],
      )
      requireSchedule(row.name === teacher.name, 'teacher_identity_conflict')
      await this.db.query(
        'insert into public.schedule_lesson_teachers (lesson_id,data_source_id,group_id,teacher_id) values ($1,$2,$3,$4)',
        [id, target.sourceId, target.groupId, row.id],
      )
    }
    for (const [position, place] of places.entries()) {
      await this.db.query(
        'insert into public.schedule_lesson_rooms (lesson_id,position,room_id,kind,label) values ($1,$2,$3,$4,$5)',
        [id, position, place.roomId, place.kind, place.label],
      )
    }
  }

  private async history(
    target: Target,
    runId: string,
    lessonId: string,
    kind: 'changed' | 'source_missing',
    before: Lesson,
    after: Lesson | null,
    candidateKind?: string,
  ) {
    await this.db.query(
      `insert into public.schedule_lesson_changes
         (lesson_id,sync_log_id,data_source_id,group_id,kind,previous_values,new_values)
       values ($1,$2,$3,$4,$5,$6,$7)`,
      [
        lessonId,
        runId,
        target.sourceId,
        target.groupId,
        kind,
        historyValues(before),
        candidateKind
          ? { ...historyValues(after), candidateKind, confirmed: false }
          : historyValues(after),
      ],
    )
  }
}

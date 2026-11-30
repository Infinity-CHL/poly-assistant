import {
  ScheduleError,
  groupCode,
  requireSchedule,
  scheduleMode,
  type Provenance,
  type ScheduleSource,
  type Scope,
} from './contract.ts'
import {
  isoDate,
  normalizeSchedule,
  type Lesson,
  type NormalizedSchedule,
} from './normalize.ts'

export interface StoredLesson {
  id: string
  lesson: Lesson
}

export interface SyncResult {
  status: 'published' | 'held'
  code?: string
  received: number
  occurrences: number
  added: number
  changed: number
  missing: number
}

export interface ScheduleStore {
  start(): Promise<string>
  publish(
    scope: Scope,
    source: NormalizedSchedule,
    startedAt: string,
  ): Promise<SyncResult>
  fail(
    scope: Scope,
    provenance: Provenance,
    startedAt: string,
    code: string,
  ): Promise<void>
}

const editKey = (lesson: Lesson) =>
  JSON.stringify([lesson.startsAt, lesson.subject])

function index<T>(rows: readonly T[], getKey: (row: T) => string) {
  const indexed = new Map<string, T[]>()
  for (const row of rows) {
    const key = getKey(row)
    const matches = indexed.get(key)
    if (matches) matches.push(row)
    else indexed.set(key, [row])
  }
  return indexed
}

export function compareSchedule(previous: StoredLesson[], next: Lesson[]) {
  const oldByFingerprint = new Map(
    previous.map((row) => [row.lesson.fingerprint, row]),
  )
  const newFingerprints = new Set(next.map((row) => row.fingerprint))
  const unchanged = previous.filter((row) =>
    newFingerprints.has(row.lesson.fingerprint),
  )
  const unmatchedOld = previous.filter(
    (row) => !newFingerprints.has(row.lesson.fingerprint),
  )
  const unmatchedNew = next.filter(
    (row) => !oldByFingerprint.has(row.fingerprint),
  )
  const oldKeys = index(previous, (row) => editKey(row.lesson))
  const newKeys = index(next, editKey)
  const edits = new Map<string, { before: StoredLesson; after: Lesson }>()

  for (const after of unmatchedNew) {
    const key = editKey(after)
    const matches = oldKeys.get(key)
    const before = matches?.[0]
    if (before && matches.length === 1 && newKeys.get(key)?.length === 1) {
      edits.set(after.fingerprint, { before, after })
    }
  }

  const editedIds = new Set([...edits.values()].map(({ before }) => before.id))
  const missing = unmatchedOld.filter((row) => !editedIds.has(row.id))
  const added = unmatchedNew.filter((row) => !edits.has(row.fingerprint))
  const addedSubjects = new Set(added.map(({ subject }) => subject))
  const addedTimes = new Set(added.map(({ startsAt }) => startsAt))
  const ambiguous = missing.some(
    ({ lesson }) =>
      addedSubjects.has(lesson.subject) || addedTimes.has(lesson.startsAt),
  )
  return { unchanged, added, edits: [...edits.values()], missing, ambiguous }
}

type MissingLessonSignal =
  | { kind: 'possible_reschedule'; replacement: Lesson }
  | { kind: 'possible_cancellation' | 'unresolved' }

// The source supplies neither stable lesson IDs nor verified cancellation flags.
export function detectMissingLessonSignals(
  missing: StoredLesson[],
  added: Lesson[],
) {
  const bySubjectAndType = (lesson: Lesson) =>
    JSON.stringify([lesson.subject, lesson.type])
  const missingKeys = index(missing, ({ lesson }) => bySubjectAndType(lesson))
  const addedKeys = index(added, bySubjectAndType)
  const addedSubjects = new Set(added.map(({ subject }) => subject))
  const addedTimes = new Set(added.map(({ startsAt }) => startsAt))
  return new Map<string, MissingLessonSignal>(
    missing.map(({ id, lesson }) => {
      const key = bySubjectAndType(lesson)
      const candidates = addedKeys.get(key) ?? []
      if (
        !addedSubjects.has(lesson.subject) &&
        !addedTimes.has(lesson.startsAt)
      )
        return [id, { kind: 'possible_cancellation' }]
      if (missingKeys.get(key)?.length === 1 && candidates.length === 1) {
        return [
          id,
          { kind: 'possible_reschedule', replacement: candidates[0]! },
        ]
      }
      return [id, { kind: 'unresolved' }]
    }),
  )
}

export async function synchronizeSchedule(
  store: ScheduleStore,
  source: ScheduleSource,
  scope: Scope,
): Promise<SyncResult> {
  groupCode(scope.group)
  scheduleMode(scope.mode)
  requireSchedule(
    isoDate(scope.periodStart) < isoDate(scope.periodEnd),
    'invalid_expected_period',
  )
  const startedAt = await store.start()
  try {
    const reading = await source.read(scope)
    requireSchedule(
      reading.provenance === source.provenance,
      'provenance_mismatch',
    )
    const schedule = normalizeSchedule(reading, scope.group, scope.mode)
    requireSchedule(
      schedule.periodStart === scope.periodStart &&
        schedule.periodEnd === scope.periodEnd,
      'period_mismatch',
    )
    return await store.publish(scope, schedule, startedAt)
  } catch (error) {
    const code =
      error instanceof ScheduleError ? error.code : 'unexpected_sync_error'
    await store.fail(scope, source.provenance, startedAt, code)
    return {
      status: 'held',
      code,
      received: 0,
      occurrences: 0,
      added: 0,
      changed: 0,
      missing: 0,
    }
  }
}

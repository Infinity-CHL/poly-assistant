import type { Database, Tables } from '../api/database.types.ts'
import { addCalendarDays, moscowInstant, parseCalendarDate } from './moscow-date.ts'
import { moscowDay } from './student-date.ts'
import { taskDeadlinePhase } from './task-deadlines.ts'

type ScheduleRow = Pick<Database['public']['Views']['schedule_calendar']['Row'],
  'id' | 'starts_at' | 'ends_at' | 'status' | 'audience' | 'subgroup_ids' | 'subject_name' | 'in_session' | 'lesson_type' | 'location_label'>
type Task = Pick<Tables<'tasks'>, 'id' | 'owner_id' | 'title' | 'due_at' | 'status' | 'priority'>
type Coverage = { last_synced_at: string; period_start: string; period_end: string }
type Lesson<T> = { row: T; start: number; end: number; uncertain: boolean }
const dayMs = 86_400_000
export const semesterHorizon = 120

export function publishedLessons<T extends ScheduleRow>(rows: readonly T[], subgroup?: string) {
  const seen = new Set<string>()
  return rows.flatMap((row): Lesson<T>[] => {
    if (row.status !== 'scheduled' || (row.id && seen.has(row.id))) return []
    if (subgroup && row.audience === 'subgroups' && row.subgroup_ids?.length &&
      !row.subgroup_ids.includes(subgroup)) return []
    const start = Date.parse(row.starts_at ?? '')
    const end = Date.parse(row.ends_at ?? '')
    if (!(end > start)) return []
    if (row.id) seen.add(row.id)
    return [{
      row, start, end,
      uncertain: row.audience !== 'group' &&
        !(row.audience === 'subgroups' && subgroup && row.subgroup_ids?.includes(subgroup)),
    }]
  }).sort((a, b) => a.start - b.start || a.end - b.end)
}

export function scheduleDayState(
  scopes: readonly Coverage[] | undefined,
  day: string,
  now: number,
): 'unconfirmed' | 'stale' | 'confirmed' {
  const checked = scopes?.filter((item) => item.period_start <= day && item.period_end > day)
    .map((item) => Date.parse(item.last_synced_at)).filter(Number.isFinite)
  if (!checked?.length) return 'unconfirmed'
  return now - Math.max(...checked) > 7 * dayMs ? 'stale' : 'confirmed'
}

function intervals<T extends ScheduleRow>(lessons: readonly Lesson<T>[], campus: (label: string) => string | undefined) {
  const result: { start: number; end: number; minutes: number; travel: boolean }[] = []
  let end = -Infinity
  let previous: string | undefined
  for (const lesson of lessons) {
    const current = campus(lesson.row.location_label ?? '')
    if (lesson.start > end && Number.isFinite(end)) {
      result.push({ start: end, end: lesson.start, minutes: Math.floor((lesson.start - end) / 60_000),
        travel: Boolean(current && previous && current !== previous) })
    }
    if (lesson.end > end) {
      end = lesson.end
      previous = current
    } else if (lesson.end === end && current !== previous) previous = undefined
  }
  return result
}

export function smartDay<T extends ScheduleRow, U extends Task>({
  day, now, rows, scopes, tasks, owner, subgroup, campus = () => undefined,
}: {
  day: string; now: number; rows?: readonly T[]; scopes?: readonly Coverage[]
  tasks?: readonly U[]; owner: string; subgroup?: string; campus?: (label: string) => string | undefined
}) {
  const from = Date.parse(moscowInstant(day))
  const until = Date.parse(moscowInstant(addCalendarDays(day, 1)))
  const lessons = publishedLessons(rows ?? [], subgroup).filter((item) => item.start >= from && item.start < until)
  const state = rows === undefined ? 'unconfirmed' : scheduleDayState(scopes, day, now)
  const uncertain = lessons.some((item) => item.uncertain)
    || Boolean(rows?.some((row) => row.status === 'scheduled' && (
      !Number.isFinite(Date.parse(row.starts_at ?? '')) ||
      !(Date.parse(row.ends_at ?? '') > Date.parse(row.starts_at ?? ''))
    )))
  const active = (tasks ?? []).filter((task) => task.owner_id === owner && task.status === 'pending')
  const dueTime = (task: Task) => {
    const time = Date.parse(task.due_at ?? '')
    return Number.isFinite(time) ? time : Infinity
  }
  const byDeadline = (a: Task, b: Task) => dueTime(a) - dueTime(b) || a.id.localeCompare(b.id)
  const overdue = active.filter((task) => taskDeadlinePhase(task, now) === 'overdue').sort(byDeadline)
  const due = active.filter((task) => {
    const at = Date.parse(task.due_at ?? '')
    return at >= from && at < until
  }).sort(byDeadline)
  const priority = { high: 2, normal: 1, low: 0 }
  const overdueIds = new Set(overdue.map(({ id }) => id))
  const rank = (value: string) => value === 'high' || value === 'low' ? priority[value] : priority.normal
  const priorities = [...active].sort((a, b) => Number(overdueIds.has(b.id)) - Number(overdueIds.has(a.id))
    || rank(b.priority) - rank(a.priority) || byDeadline(a, b))
  const gaps = state === 'confirmed' && !uncertain ? intervals(lessons, campus) : []
  const windows = gaps.filter((gap) => gap.minutes >= 30)
  const agenda = [
    ...lessons.map((lesson) => ({ kind: 'lesson' as const, at: lesson.start, lesson })),
    ...due.map((task) => ({ kind: 'task' as const, at: Date.parse(task.due_at ?? ''), task })),
  ].sort((a, b) => a.at - b.at)
  return {
    state, uncertain, lessons, due, overdue, priorities, agenda, windows,
    breaks: gaps.filter((gap) => gap.minutes < 30),
    current: lessons.find(({ start, end }) => start <= now && end > now),
    next: lessons.find(({ start }) => start > now),
    upcomingDeadlines: active.filter((task): task is U & { due_at: string } =>
      task.due_at !== null && Date.parse(task.due_at) > now).sort(byDeadline),
    latestEnd: lessons.length ? Math.max(...lessons.map((item) => item.end)) : undefined,
  }
}

export function semesterEvents<T extends ScheduleRow>(rows: readonly T[], subgroup: string | undefined, now: number) {
  const today = parseCalendarDate(moscowDay(new Date(now)))
  return publishedLessons(rows, subgroup)
    .filter(({ row, end }) => row.in_session && end > now &&
      /экзамен|зач[её]т|\bexam\b|\bcredit test\b/iu.test(row.lesson_type ?? '') &&
      !/консультац|\bconsultation\b/iu.test(row.lesson_type ?? ''))
    .map((event) => ({ ...event,
      days: Math.max(0, (parseCalendarDate(moscowDay(new Date(event.start))) - today) / dayMs),
    }))
}

export function tasksForSubject<T extends Task>(tasks: readonly T[], owner: string, subject: string) {
  const normalize = (value: string) => value.normalize('NFC').trim().toLowerCase()
  return tasks.filter((task) => task.owner_id === owner &&
    normalize(task.title).endsWith(' — ' + normalize(subject)))
}

import { createHash } from 'node:crypto'
import {
  addCalendarDays,
  isoWeekday,
  moscowInstant,
  parseCalendarDate,
} from '../../src/shared/lib/moscow-date.ts'
import {
  groupCode,
  list,
  object,
  requireSchedule,
  string,
  type Reading,
  type ScheduleMode,
} from './contract.ts'

const daySlots = [
  '09:00/10:30',
  '10:40/12:10',
  '12:20/13:50',
  '14:30/16:00',
  '16:10/17:40',
]
const slotsByProfile = [
  [...daySlots, '17:50/19:20', '19:30/21:00'],
  [...daySlots, '18:20/19:40', '19:50/21:10'],
  [...daySlots, '18:30/20:00', '20:10/21:40'],
]

export interface Teacher {
  externalId: string
  name: string
}

export interface Location {
  kind: 'room' | 'online' | 'other'
  label: string
  buildingCode?: string
  roomCode?: string
}

export interface Lesson {
  fingerprint: string
  sourcePeriod?: { from: string; through: string }
  subject: string
  type: string | null
  startsAt: string
  endsAt: string
  slot: number
  teacherLabel: string | null
  teachers: Teacher[]
  locations: Location[]
  audience: 'unknown'
  reviewReasons: string[]
}

export interface NormalizedSchedule {
  provenance: Reading['provenance']
  group: string
  periodStart: string
  periodEnd: string
  gridShape: 'weekly' | 'dated'
  profile: number
  inputCount: number
  lessons: Lesson[]
}

export function isoDate(value: unknown): string {
  const date = string(value, 10)
  try {
    parseCalendarDate(date)
  } catch {
    requireSchedule(false, 'invalid_date')
  }
  requireSchedule(date >= '2000-01-01' && date <= '2099-12-31', 'invalid_date')
  return date
}

function plain(value: unknown, max = 240): string {
  const label = string(value, max).trim().replace(/\s+/g, ' ').normalize('NFC')
  requireSchedule(
    !/[<>]/.test(label) &&
      ![...label].some((character) => character.charCodeAt(0) < 32),
    'unsafe_text',
  )
  return label
}

function parseTeachers(raw: Record<string, unknown>): Teacher[] {
  if (raw.teachers === undefined) return []
  const teachers = new Map<string, Teacher>()
  const values = list(raw.teachers)
  requireSchedule(values.length <= 32, 'too_many_teachers')
  for (const value of values) {
    const teacher = object(value)
    requireSchedule(
      typeof teacher.id === 'number' &&
        Number.isSafeInteger(teacher.id) &&
        teacher.id > 0,
      'invalid_teacher',
    )
    const name = plain(teacher.name)
    const externalId = String(teacher.id)
    requireSchedule(
      name &&
        (!teachers.has(externalId) || teachers.get(externalId)?.name === name),
      'invalid_teacher',
    )
    teachers.set(externalId, { externalId, name })
  }
  return [...teachers.values()].sort((a, b) =>
    a.externalId.localeCompare(b.externalId, 'en'),
  )
}

function parseLocations(raw: Record<string, unknown>): Location[] {
  const found = new Map<string, Location>()
  const auditories = list(raw.auditories)
  const shortRooms = list(raw.shortRooms)
  requireSchedule(
    auditories.length <= 32 && shortRooms.length <= 32,
    'too_many_locations',
  )
  const labels = [
    ...auditories.map((value) => string(object(value).title, 4000)),
    ...shortRooms.map((value) => string(value, 240)),
  ]
  for (const rawLabel of labels) {
    let location: Location
    if (
      /<[a-z!/]/i.test(rawLabel) ||
      /https?:\/\//i.test(rawLabel) ||
      /webinar|\blms\b|^сдо$|онлайн/i.test(rawLabel)
    ) {
      const online =
        /webinar|my\.mts-link|online\.mospolytech|\blms\b|сдо|онлайн/i.test(
          rawLabel,
        )
      location = online
        ? { kind: 'online', label: 'Дистанционно' }
        : { kind: 'other', label: 'Место требует уточнения' }
    } else {
      const label = plain(rawLabel)
      if (!label) continue
      const room =
        /^(НД|АВ|ПК|ПР|СС|А|Б|В|Н|М)\s*[- ]?\s*(\d[\p{L}\d-]*)$/iu.exec(label)
      const buildingCode = room?.[1]?.toLocaleUpperCase('ru')
      const roomCode = room?.[2]?.toLocaleUpperCase('ru')
      location =
        buildingCode && roomCode
          ? {
              kind: 'room',
              label: buildingCode + roomCode,
              buildingCode,
              roomCode,
            }
          : { kind: 'other', label }
    }
    found.set(location.kind + ':' + location.label, location)
  }
  return [...found.values()].sort((a, b) =>
    a.label.localeCompare(b.label, 'ru'),
  )
}

function datesFor(
  day: string,
  dated: boolean,
  from: string,
  to: string,
  week: unknown,
) {
  if (dated) {
    requireSchedule(
      isoDate(day) === from && day === to,
      'inconsistent_dated_lesson',
    )
    return [day]
  }
  requireSchedule(/^[1-7]$/.test(day), 'invalid_weekday')
  requireSchedule(week === '', 'unknown_week_pattern')
  let cursor = addCalendarDays(from, (Number(day) - isoWeekday(from) + 7) % 7)
  const dates = []
  for (; cursor <= to; cursor = addCalendarDays(cursor, 7)) dates.push(cursor)
  requireSchedule(dates.length > 0, 'empty_recurrence')
  return dates
}

export function normalizeSchedule(
  reading: Reading,
  expectedGroup: string,
  mode: ScheduleMode,
): NormalizedSchedule {
  const source = object(reading.payload)
  requireSchedule(
    source.status === 'ok' && typeof source.isSession === 'boolean',
    'invalid_source_status',
  )
  const dated = source.isSession
  requireSchedule(mode !== 'session' || dated, 'unexpected_session_shape')
  const group = object(source.group)
  const code = groupCode(group.title)
  requireSchedule(code === expectedGroup, 'group_mismatch')
  const periodStart = isoDate(group.dateFrom)
  const lastDate = isoDate(group.dateTo)
  requireSchedule(
    periodStart <= lastDate && lastDate <= addCalendarDays(periodStart, 366),
    'invalid_period',
  )
  const periodEnd = addCalendarDays(lastDate, 1)
  requireSchedule(
    typeof group.evening === 'number' && Number.isInteger(group.evening),
    'unknown_bell_profile',
  )
  const profile = slotsByProfile[group.evening]
  requireSchedule(profile, 'unknown_bell_profile')
  const grid = object(source.grid)
  if (reading.provenance === 'approved') {
    if (dated) {
      for (
        let date = periodStart;
        date < periodEnd;
        date = addCalendarDays(date, 1)
      ) {
        requireSchedule(Object.hasOwn(grid, date), 'incomplete_grid')
      }
    } else {
      for (const weekday of ['1', '2', '3', '4', '5', '6']) {
        requireSchedule(Object.hasOwn(grid, weekday), 'incomplete_grid')
      }
    }
  }
  const lessons = new Map<string, Lesson>()
  let inputCount = 0

  for (const [day, timeSlots] of Object.entries(grid)) {
    requireSchedule(
      dated
        ? isoDate(day) >= periodStart && day < periodEnd
        : /^[1-7]$/.test(day),
      'invalid_grid_day',
    )
    for (const [key, rows] of Object.entries(object(timeSlots))) {
      requireSchedule(/^[1-7]$/.test(key), 'unknown_slot')
      const slot = Number(key)
      const [startClock, endClock] = profile[slot - 1]?.split('/') ?? []
      requireSchedule(startClock && endClock, 'unknown_slot')
      for (const row of list(rows)) {
        inputCount++
        requireSchedule(inputCount <= 2000, 'too_many_source_lessons')
        const raw = object(row)
        const from = isoDate(raw.df)
        const to = isoDate(raw.dt)
        requireSchedule(
          periodStart <= from && from <= to && to <= lastDate,
          'lesson_outside_period',
        )
        const subject = plain(raw.sbj)
        requireSchedule(subject, 'empty_subject')
        const type = raw.type == null ? null : plain(raw.type, 120) || null
        const teachers = parseTeachers(raw)
        const teacherLabel = teachers.length
          ? teachers.map(({ name }) => name).join(', ')
          : raw.teacher == null
            ? null
            : plain(raw.teacher, 2000) || null
        const locations = parseLocations(raw)
        const reviewReasons = ['audience_unconfirmed']
        if (locations.length > 1 || teachers.length > 1)
          reviewReasons.push('assignments_unconfirmed')

        for (const date of datesFor(day, dated, from, to, raw.week)) {
          const startsAt = moscowInstant(date, startClock)
          const endsAt = moscowInstant(date, endClock)
          const lesson = {
            subject,
            type,
            startsAt,
            endsAt,
            slot,
            teacherLabel,
            teachers,
            locations,
            audience: 'unknown' as const,
            reviewReasons,
          }
          const fingerprint =
            'v1:' +
            createHash('sha256').update(JSON.stringify(lesson)).digest('hex')
          requireSchedule(!lessons.has(fingerprint), 'ambiguous_duplicate')
          requireSchedule(lessons.size < 10_000, 'too_many_occurrences')
          lessons.set(fingerprint, {
            ...lesson,
            fingerprint,
            ...(!dated && { sourcePeriod: { from, through: to } }),
          })
        }
      }
    }
  }
  requireSchedule(lessons.size > 0, 'empty_schedule')
  return {
    provenance: reading.provenance,
    group: code,
    periodStart,
    periodEnd,
    gridShape: dated ? 'dated' : 'weekly',
    profile: group.evening,
    inputCount,
    lessons: [...lessons.values()].sort(
      (a, b) =>
        a.startsAt.localeCompare(b.startsAt) ||
        a.fingerprint.localeCompare(b.fingerprint),
    ),
  }
}

import type {
  AssistantBlock,
  AssistantMetadata,
} from '../../../src/shared/lib/assistant-response.ts'
import { scheduleHref } from '../../../src/shared/lib/schedule-link.ts'
import {
  addCalendarDays,
  moscowInstant,
  parseCalendarDate,
} from '../../../src/shared/lib/moscow-date.ts'
import type {
  createScheduleReader,
  ScheduleEntry,
} from '../../../src/entities/schedule/api/reader.ts'
import { moscowDate, type ScheduleTool, type ScheduleArgs } from './intent.ts'

type Reader = Pick<
  ReturnType<typeof createScheduleReader>,
  'between' | 'session' | 'next' | 'coverageRange'
>
type Scope = Awaited<ReturnType<Reader['coverageRange']>>[number]

export interface StudentSchedule {
  groupId: string
  group: string
  subgroupId?: string
}

export interface ScheduleFacts {
  lessons: ScheduleEntry[]
  windows: { start: Date; end: Date }[]
  missingDays: string[]
  stale: boolean
  unconfirmed: boolean
}

export interface ScheduleAnswer {
  text: string
  metadata?: AssistantMetadata
  facts?: ScheduleFacts
}

export interface LessonSelection {
  id?: string
  subject?: string
  detail?: 'teacher' | 'location'
}

const time = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  hour: '2-digit',
  minute: '2-digit',
})
const dateLabel = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  day: 'numeric',
  month: 'long',
})
const stamp = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  dateStyle: 'short',
  timeStyle: 'short',
})
const dayLabel = (date: string) =>
  dateLabel.format(new Date(moscowInstant(date)))
const maxAge = 7 * 24 * 60 * 60 * 1000

const labels = {
  get_schedule: { type: 'schedule', title: 'Расписание' },
  get_next_lesson: { type: 'lesson', title: 'Ближайшее занятие' },
  get_exam_schedule: { type: 'schedule', title: 'Экзаменационная сессия' },
  get_free_time: { type: 'free_time', title: 'Свободное время' },
} as const

function reliableLessons(rows: ScheduleEntry[]) {
  return rows
    .flatMap((row) => {
      if (
        row.status !== 'scheduled' ||
        !row.starts_at ||
        !row.ends_at ||
        !row.subject_name
      )
        return []
      const start = new Date(row.starts_at)
      const end = new Date(row.ends_at)
      if (
        !Number.isFinite(start.getTime()) ||
        end <= start ||
        !Number.isFinite(end.getTime())
      )
        return []
      return [{ row, start, end }]
    })
    .sort((a, b) => a.start.getTime() - b.start.getTime())
}

function coverage(scopes: Scope[], start: string, end: string) {
  const daily: string[] = []
  const missingDays: string[] = []
  const relevant = scopes.filter(
    (scope) => scope.period_start < end && scope.period_end > start,
  )
  const byTime = (a: string, b: string) => Date.parse(a) - Date.parse(b)
  for (let day = start; day < end; day = addCalendarDays(day, 1)) {
    const synced = relevant
      .filter((scope) => scope.period_start <= day && day < scope.period_end)
      .map(({ last_synced_at }) => last_synced_at)
      .filter((value): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value)))
      .sort(byTime)
      .at(-1)
    if (synced) daily.push(synced)
    else missingDays.push(day)
  }
  const changed = relevant
    .map(({ last_changed_at }) => last_changed_at)
    .filter((value): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value)))
    .sort(byTime)
    .at(-1)
  return { missingDays, sync: daily.sort(byTime)[0], changed }
}

function sourceHref(rows: ScheduleEntry[]) {
  const match = rows.find(
    (row) =>
      row.source_url &&
      URL.parse(row.source_url)?.origin === 'https://rasp.dmami.ru',
  )
  return match?.source_url ?? 'https://rasp.dmami.ru/'
}

export async function runScheduleTool(
  reader: Reader,
  name: ScheduleTool,
  args: ScheduleArgs,
  student: StudentSchedule,
  now: Date,
  selection?: LessonSelection,
  collectFacts = false,
): Promise<ScheduleAnswer> {
  let { start, end } = args
  const label = labels[name]
  let raw: ScheduleEntry[]
  let scopes: Scope[]
  if (name === 'get_next_lesson') {
    const next = await reader.next(
      student,
      new Date(Math.max(now.getTime(), Date.parse(moscowInstant(start)))),
    )
    raw = next ? [next] : []
    const lessonDay = next?.starts_at && moscowDate(new Date(next.starts_at))
    if (lessonDay && lessonDay >= start) {
      end = addCalendarDays(lessonDay, 1)
      // Long unimported intervals are never presented as complete.
      if (
        parseCalendarDate(end) - parseCalendarDate(start) >
        120 * 86_400_000
      ) {
        start = lessonDay
        end = addCalendarDays(lessonDay, 1)
      }
    }
    const scopesByMode = await Promise.all([
      reader.coverageRange(student.groupId, start, end, 'regular'),
      reader.coverageRange(student.groupId, start, end, 'session'),
    ])
    scopes = scopesByMode.flat()
    if (collectFacts && next?.starts_at && lessonDay) {
      const simultaneous = (
        await reader.between(student, lessonDay, addCalendarDays(lessonDay, 1))
      ).filter(
        (row) =>
          row.status === 'scheduled' &&
          row.starts_at === next.starts_at &&
          row.id !== next.id,
      )
      raw.push(...simultaneous)
    }
  } else {
    const session = name === 'get_exam_schedule'
    const [rows, coverageRows] = await Promise.all([
      session
        ? reader.session(student, start, end)
        : reader.between(student, start, end),
      reader.coverageRange(
        student.groupId,
        start,
        end,
        session ? 'session' : undefined,
      ),
    ])
    raw = rows
    scopes = coverageRows
  }

  const { missingDays, sync, changed } = coverage(scopes, start, end)
  const available = reliableLessons(raw).filter(
    ({ row }) =>
      (!selection?.id || row.id === selection.id) &&
      (!selection?.subject || row.subject_name === selection.subject),
  )
  const lessons = args.firstExam
    ? available
        .filter(
          ({ row }) =>
            /экзамен/iu.test(row.lesson_type ?? '') &&
            !/консультац/iu.test(row.lesson_type ?? ''),
        )
        .slice(0, 1)
    : available
  const unconfirmed = available.some(
    ({ row }) =>
      row.audience === 'unknown' ||
      (!student.subgroupId && row.audience === 'subgroups'),
  )
  const timing = (entry: (typeof lessons)[number]) =>
    time.format(entry.start) + '–' + time.format(entry.end)
  const rowItem = (entry: (typeof lessons)[number]) => ({
    title:
      dateLabel.format(entry.start) +
      ', ' +
      timing(entry) +
      ' · ' +
      entry.row.subject_name,
    detail: [
      entry.row.lesson_type,
      entry.row.location_label,
      entry.row.teacher_name,
      entry.row.audience === 'unknown'
        ? 'Подгруппа в источнике не указана'
        : !student.subgroupId && entry.row.audience === 'subgroups'
          ? 'Занятие для отдельной подгруппы'
          : null,
    ]
      .filter(Boolean)
      .join(' · '),
  })
  let referenced = lessons.length === 1 ? lessons[0] : undefined
  const firstLesson = lessons[0]
  const shownDate =
    firstLesson && name === 'get_next_lesson'
      ? moscowDate(firstLesson.start)
      : args.start
  const exactDay = args.end === addCalendarDays(args.start, 1)
  const when = exactDay
    ? dayLabel(args.start)
    : dayLabel(start) + ' — ' + dayLabel(addCalendarDays(end, -1))
  const windows: ScheduleFacts['windows'] = []
  const freeItems: NonNullable<AssistantBlock['items']> = []
  if (name === 'get_free_time' || collectFacts) {
    for (let d = start; d < end; d = addCalendarDays(d, 1)) {
      if (missingDays.includes(d)) continue
      const daily = lessons.filter((lesson) => moscowDate(lesson.start) === d)
      if (!daily.length) {
        freeItems.push({ title: dayLabel(d) + ' · занятий в расписании нет' })
        continue
      }
      let previousEnd = daily[0]?.end
      for (const lesson of daily.slice(1)) {
        if (!previousEnd) break
        if (lesson.start > previousEnd) {
          windows.push({ start: previousEnd, end: lesson.start })
          freeItems.push({
            title:
              dayLabel(d) +
              ', ' +
              time.format(previousEnd) +
              '–' +
              time.format(lesson.start),
            detail:
              Math.floor(
                (lesson.start.getTime() - previousEnd.getTime()) / 60_000,
              ) + ' мин между занятиями',
          })
        }
        if (lesson.end > previousEnd) previousEnd = lesson.end
      }
    }
  }
  let text: string
  let items: AssistantBlock['items'] = lessons.slice(0, 16).map(rowItem)
  if (name === 'get_free_time') {
    items = freeItems
    text = !sync
      ? 'На этот период расписание не импортировано, поэтому определить свободное время нельзя.'
      : items.length
        ? 'По сохранённому расписанию есть окна или дни без занятий. Смотри интервалы в карточке.'
        : 'В покрытой части расписания окон между занятиями не нашлось.'
  } else if (args.ordinal) {
    const slots = [...new Set(lessons.map(({ start }) => start.toISOString()))]
    const slot = slots[args.ordinal - 1]
    const selected = lessons.filter(({ start }) => start.toISOString() === slot)
    items = selected.map(rowItem)
    const first = selected[0]
    referenced = selected.length === 1 ? first : undefined
    text = first
      ? args.ordinal +
        '-я пара ' +
        dayLabel(args.start) +
        ' начинается в ' +
        time.format(first.start) +
        (selected.length === 1 ? ' · ' + first.row.subject_name : '') +
        '.'
      : !sync
        ? 'Расписание на ' +
          dayLabel(args.start) +
          ' не импортировано. Время пары неизвестно.'
        : 'Пары с таким номером на ' +
          dayLabel(args.start) +
          ' в сохранённом расписании нет.'
    if (first && unconfirmed)
      text =
        'В общем списке ' +
        text.charAt(0).toLowerCase() +
        text.slice(1) +
        ' Номер пары может отличаться у твоей подгруппы.'
  } else if (selection && !lessons.length) {
    text = !sync
      ? 'Расписание на этот период не импортировано. Проверить выбранное занятие нельзя.'
      : 'В сохранённой части расписания выбранное занятие не найдено.'
  } else if (selection && referenced) {
    const row = referenced.row
    const detail =
      selection.detail === 'teacher'
        ? row.teacher_name
          ? 'Преподаватель — ' + row.teacher_name
          : 'Преподаватель в расписании не указан'
        : selection.detail === 'location'
          ? row.location_label
            ? 'Место занятия — ' + row.location_label
            : 'Место занятия в расписании не указано'
          : dateLabel.format(referenced.start) +
            ', ' +
            timing(referenced) +
            (row.location_label ? ' · ' + row.location_label : '')
    text = row.subject_name + ' · ' + detail + '.'
  } else if (lessons.length) {
    const first = lessons[0]
    text =
      first && (name === 'get_next_lesson' || args.firstExam)
        ? (args.firstExam
            ? 'Первый экзамен в сохранённой сессии'
            : 'Ближайшее занятие в сохранённом расписании') +
          ' — ' +
          first.row.subject_name +
          ', ' +
          dateLabel.format(first.start) +
          ' в ' +
          time.format(first.start) +
          (first.row.location_label ? ' · ' + first.row.location_label : '') +
          '.'
        : 'В сохранённом расписании на ' +
          when +
          ' есть ' +
          (name === 'get_exam_schedule' ? 'события сессии' : 'занятия') +
          '. Время и дисциплины — в карточке.'
  } else {
    text = !sync
      ? name === 'get_exam_schedule'
        ? 'Расписание сессии на этот период не импортировано. Даты экзаменов неизвестны.'
        : 'Расписание на этот период не импортировано. Нельзя сказать, есть ли занятия.'
      : name === 'get_next_lesson'
        ? 'В покрытой части сохранённого расписания ближайшего занятия нет.'
        : name === 'get_exam_schedule'
          ? 'В покрытой части расписания ' +
            (args.firstExam ? 'экзаменов' : 'событий сессии') +
            ' нет.'
          : missingDays.length
            ? 'В покрытой части расписания занятий нет.'
            : 'По сохранённому расписанию на ' + when + ' занятий нет.'
  }
  const saved =
    sync ??
    raw
      .flatMap(({ synced_at }) => (synced_at ? [synced_at] : []))
      .sort()
      .at(-1)
  const stale = Boolean(saved && now.getTime() - Date.parse(saved) > maxAge)
  const note = [
    missingDays.length
      ? sync
        ? 'Часть периода не покрыта импортом.'
        : raw.length ? 'Покрытие импорта не подтверждено; сохранённые занятия могут быть неполными.' : ''
      : '',
    unconfirmed
      ? student.subgroupId
        ? 'У некоторых занятий источник не указал подгруппу.'
        : 'Подгруппа не подтверждена. Часть занятий может относиться к другой подгруппе.'
      : '',
    saved
      ? (stale ? 'Данные могут быть устаревшими. ' : '') +
        (sync ? 'Последняя успешная проверка: ' : 'Дата сохранения записей: ') +
        stamp.format(new Date(saved)) +
        ' (Москва).'
      : '',
    changed ? 'Последнее изменение: ' + stamp.format(new Date(changed)) + ' (Москва).' : '',
    items.length > 16 ||
    (lessons.length > 16 && !args.ordinal && name !== 'get_free_time')
      ? 'Полный список — в разделе «Пары».'
      : '',
  ]
    .filter(Boolean)
    .join(' ')
  return {
    text: note ? text + ' ' + note : text,
    ...(collectFacts
      ? {
          facts: {
            lessons: lessons.map((lesson) => lesson.row),
            windows,
            missingDays,
            stale,
            unconfirmed:
              unconfirmed ||
              raw.some(
                (row) =>
                  row.status === 'scheduled' &&
                  !available.some((lesson) => lesson.row === row),
              ),
          },
        }
      : {}),
    metadata: {
      blocks: [
        {
          ...label,
          title: label.title + ' · ' + student.group,
          items: items.slice(0, 16),
          href: scheduleHref(shownDate),
        },
      ],
      sources: saved
        ? [
            {
              title: 'Официальное расписание Московского Политеха',
              url: sourceHref(raw),
            },
          ]
        : [],
      context: {
        date: shownDate,
        periodEnd:
          label.type === 'lesson' ? addCalendarDays(shownDate, 1) : args.end,
        group: student.group,
        topic: label.type,
        tool: name,
        lesson:
          name !== 'get_free_time'
            ? (referenced?.row.id ?? undefined)
            : undefined,
        subject:
          name !== 'get_free_time'
            ? (referenced?.row.subject_name ?? selection?.subject ?? undefined)
            : undefined,
        subjects:
          name !== 'get_free_time'
            ? [
                ...new Set(
                  lessons
                    .slice(0, 16)
                    .flatMap(({ row }) =>
                      row.subject_name ? [row.subject_name] : [],
                    ),
                ),
              ]
            : undefined,
      },
    },
  }
}

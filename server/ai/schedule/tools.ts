import { lessonLocationLabel, lessonTypeLabel } from '../../../src/shared/lib/schedule-language.ts'
import { lessonSubgroupNumbers } from '../../../src/shared/lib/schedule-subgroups.ts'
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
  demo?: boolean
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

function scheduleFormats(locale: string) {
const time = new Intl.DateTimeFormat(locale, {
  timeZone: 'Europe/Moscow',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const dateLabel = new Intl.DateTimeFormat(locale, {
  timeZone: 'Europe/Moscow',
  day: 'numeric',
  month: 'long',
})
const dayLabel = (date: string) =>
  dateLabel.format(new Date(moscowInstant(date)))
return { time, dateLabel, dayLabel }
}
const maxAge = 7 * 24 * 60 * 60 * 1000

const labels = {
  get_schedule: { type: 'schedule', title: 'Расписание' },
  get_next_lesson: { type: 'lesson', title: 'Ближайшее занятие' },
  get_exam_schedule: { type: 'schedule', title: 'Экзаменационная сессия' },
  get_free_time: { type: 'free_time', title: 'Свободное время' },
} as const

const englishTitles = {
  get_schedule: 'Schedule',
  get_next_lesson: 'Next class',
  get_exam_schedule: 'Exam schedule',
  get_free_time: 'Free time',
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

function hasSubgroupLabel(row: ScheduleEntry) {
  return (
    Boolean(row.subgroup_ids?.length) ||
    lessonSubgroupNumbers(row).length > 0
  )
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
  return { missingDays, sync: daily.sort(byTime)[0] }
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
  language: 'ru' | 'en' = 'ru',
): Promise<ScheduleAnswer> {
  const { time, dateLabel, dayLabel } = scheduleFormats(language === 'en' ? 'en-GB' : 'ru-RU')
  let { start, end } = args
  const label = { ...labels[name], title: language === 'en' ? englishTitles[name] : labels[name].title }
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

  const { missingDays, sync } = coverage(scopes, start, end)
  const staleCoverage = Boolean(sync && now.getTime() - Date.parse(sync) > maxAge)
  const reliable = reliableLessons(raw)
  const available = reliable.filter(({ row, start: lessonStart, end: lessonEnd }) =>
      (!selection?.id || row.id === selection.id) &&
      (!selection?.subject || row.subject_name === selection.subject) &&
      (!args.hours || (time.format(lessonStart) < args.hours.end && time.format(lessonEnd) > args.hours.start)),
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
  const unknownSubgroup = available.some(
    ({ row }) => row.audience === 'unknown' && !hasSubgroupLabel(row),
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
      lessonTypeLabel(entry.row.lesson_type, language),
      lessonLocationLabel(entry.row.location_label, language),
      entry.row.teacher_name,
      entry.row.audience === 'unknown' && !hasSubgroupLabel(entry.row)
        ? (language === 'en' ? "The source does not specify a subgroup" : 'Подгруппа в источнике не указана')
        : !student.subgroupId && entry.row.audience === 'subgroups'
          ? (language === 'en' ? "Class for a specific subgroup" : 'Занятие для отдельной подгруппы')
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
  const dates = exactDay
    ? dayLabel(args.start)
    : dayLabel(start) + ' — ' + dayLabel(addCalendarDays(end, -1))
  const when = dates + (args.hours ? ' · ' + args.hours.start + '–' + args.hours.end : '')
  const windows: ScheduleFacts['windows'] = []
  const freeItems: NonNullable<AssistantBlock['items']> = []
  const reliableWindows = sync && !missingDays.length && !staleCoverage &&
    !unconfirmed && !unknownSubgroup &&
    !raw.some((row) => row.status === 'scheduled' && !reliable.some((lesson) => lesson.row === row))
  if (reliableWindows && (name === 'get_free_time' || collectFacts)) {
    for (let d = start; d < end; d = addCalendarDays(d, 1)) {
      if (missingDays.includes(d)) continue
      const daily = lessons.filter((lesson) => moscowDate(lesson.start) === d)
      if (!daily.length) {
        freeItems.push({ title: dayLabel(d) + (language === 'en' ? " · no classes listed" : ' · занятий в расписании нет') })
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
              ) + (language === 'en' ? " min between classes" : ' мин между занятиями'),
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
    text = !reliableWindows
      ? student.demo
        ? (language === 'en' ? 'There is not enough sample data to show free time.' : 'Недостаточно демонстрационных данных, чтобы показать свободное время.')
        : (language === 'en' ? 'I can’t verify free time for this period. Check the official timetable.' : 'Не могу подтвердить свободное время на этот период. Проверь официальное расписание.')
      : items.length
        ? (language === 'en' ? "The saved schedule shows gaps or days without classes. See the card for times." : 'По сохранённому расписанию есть окна или дни без занятий. Смотри интервалы в карточке.')
        : (language === 'en' ? "There are no gaps between classes in the available part of the schedule." : 'В покрытой части расписания окон между занятиями не нашлось.')
  } else if (args.ordinal) {
    const slots = [...new Set(lessons.map(({ start }) => start.toISOString()))]
    const slot = slots[args.ordinal - 1]
    const selected = lessons.filter(({ start }) => start.toISOString() === slot)
    items = selected.map(rowItem)
    const first = selected[0]
    referenced = selected.length === 1 ? first : undefined
    text = first
      ? args.ordinal +
        (language === 'en' ? '. Class on ' : '-я пара ') +
        dayLabel(args.start) +
        (language === 'en' ? " starts at " : ' начинается в ') +
        time.format(first.start) +
        (selected.length === 1 ? ' · ' + first.row.subject_name : '') +
        '.'
      : !sync
        ? (language === 'en' ? "The schedule for " : 'Расписание на ') +
          dayLabel(args.start) +
          (language === 'en' ? " has not been imported. The class time is unknown." : ' не импортировано. Время пары неизвестно.')
        : (language === 'en' ? "No class with that number on " : 'Пары с таким номером на ') +
          dayLabel(args.start) +
          (language === 'en' ? " appears in the saved schedule." : ' в сохранённом расписании нет.')
    if (first && unconfirmed)
      text =
        (language === 'en' ? "In the shared schedule, " : 'В общем списке ') +
        text.charAt(0).toLowerCase() +
        text.slice(1) +
        (language === 'en' ? " The class number may differ for your subgroup." : ' Номер пары может отличаться у твоей подгруппы.')
  } else if (selection && !lessons.length) {
    text = !sync
      ? (language === 'en' ? "There is no imported schedule for this period. I can’t verify the selected class." : 'Расписание на этот период не импортировано. Проверить выбранное занятие нельзя.')
      : (language === 'en' ? "I couldn’t find the selected class in the available schedule." : 'В сохранённой части расписания выбранное занятие не найдено.')
  } else if (selection && referenced) {
    const row = referenced.row
    const detail =
      selection.detail === 'teacher'
        ? row.teacher_name
          ? (language === 'en' ? "Teacher — " : 'Преподаватель — ') + row.teacher_name
          : (language === 'en' ? "The schedule does not name a teacher" : 'Преподаватель в расписании не указан')
        : selection.detail === 'location'
          ? row.location_label
            ? (language === 'en' ? "Location — " : 'Место занятия — ') + lessonLocationLabel(row.location_label, language)
            : (language === 'en' ? "The schedule does not specify a location" : 'Место занятия в расписании не указано')
          : dateLabel.format(referenced.start) +
            ', ' +
            timing(referenced) +
            (row.location_label ? ' · ' + lessonLocationLabel(row.location_label, language) : '')
    text = row.subject_name + ' · ' + detail + '.'
  } else if (lessons.length) {
    const first = lessons[0]
    text =
      first && (name === 'get_next_lesson' || args.firstExam)
        ? (args.firstExam
            ? (language === 'en' ? "First exam in the saved schedule" : 'Первый экзамен в сохранённой сессии')
            : (language === 'en' ? "Next class in the saved schedule" : 'Ближайшее занятие в сохранённом расписании')) +
          ' — ' +
          first.row.subject_name +
          ', ' +
          dateLabel.format(first.start) +
          (language === 'en' ? " at " : ' в ') +
          time.format(first.start) +
          (first.row.location_label ? ' · ' + lessonLocationLabel(first.row.location_label, language) : '') +
          '.'
        : (language === 'en' ? "The saved schedule for " : 'В сохранённом расписании на ') +
          when +
          (language === 'en' ? " lists " : ' есть ') +
          (name === 'get_exam_schedule' ? (language === 'en' ? "exam session events" : 'события сессии') : (language === 'en' ? "classes" : 'занятия')) +
          (language === 'en' ? ". See the card for times and subjects." : '. Время и дисциплины — в карточке.')
  } else {
    text = !sync
      ? name === 'get_exam_schedule'
        ? (language === 'en' ? "The exam schedule has not been imported for this period. Exam dates are unknown." : 'Расписание сессии на этот период не импортировано. Даты экзаменов неизвестны.')
        : (language === 'en' ? "The schedule has not been imported for this period. I can’t tell whether you have classes." : 'Расписание на этот период не импортировано. Нельзя сказать, есть ли занятия.')
      : staleCoverage
        ? student.demo
          ? (language === 'en' ? 'There is no sample schedule for this period.' : 'Для этого периода нет демонстрационного расписания.')
          : (language === 'en' ? 'I can’t verify whether there are classes during this period. Check the official schedule.' : 'Не могу подтвердить, есть ли занятия в этот период. Проверь официальное расписание.')
      : name === 'get_next_lesson'
        ? (language === 'en' ? "The available part of the saved schedule has no upcoming class." : 'В покрытой части сохранённого расписания ближайшего занятия нет.')
        : name === 'get_exam_schedule'
          ? (language === 'en' ? "The available schedule has no " : 'В покрытой части расписания ') +
            (args.firstExam ? (language === 'en' ? "exams" : 'экзаменов') : (language === 'en' ? "exam session events" : 'событий сессии')) +
            (language === 'en' ? "." : ' нет.')
          : missingDays.length
            ? (language === 'en' ? "The available part of the schedule lists no classes." : 'В покрытой части расписания занятий нет.')
            : (language === 'en' ? "The saved schedule for " : 'По сохранённому расписанию на ') + when + (language === 'en' ? " lists no classes." : ' занятий нет.')
  }
  const saved =
    sync ??
    raw
      .flatMap(({ synced_at }) => (synced_at ? [synced_at] : []))
      .sort()
      .at(-1)
  const stale = Boolean(saved && now.getTime() - Date.parse(saved) > maxAge)
  const demoNotice = language === 'en' ? 'Sample schedule.' : 'Демонстрационное расписание.'
  const note = [
    missingDays.length
      ? sync
        ? (language === 'en' ? "Part of this period is missing from the import." : 'Часть периода не покрыта импортом.')
        : raw.length ? (language === 'en' ? "Import coverage is unconfirmed. The saved schedule may be incomplete." : 'Покрытие импорта не подтверждено; сохранённые занятия могут быть неполными.') : ''
      : '',
    unconfirmed && !student.subgroupId
      ? (language === 'en' ? 'Your subgroup is unconfirmed in your profile. Some classes may belong to another subgroup.' : 'Подгруппа не подтверждена в твоём профиле. Часть занятий может относиться к другой подгруппе.')
      : unknownSubgroup
        ? (language === 'en' ? 'The source does not specify a subgroup for some classes.' : 'У некоторых занятий источник не указал подгруппу.')
        : unconfirmed ? (language === 'en' ? 'Some classes could not be matched to your subgroup.' : 'Не удалось подтвердить, что все занятия относятся к твоей подгруппе.') : '',
    items.length > 16 ||
    (lessons.length > 16 && !args.ordinal && name !== 'get_free_time')
      ? (language === 'en' ? "See Classes for the full list." : 'Полный список — в разделе «Пары».')
      : '',
  ]
    .filter(Boolean)
    .join(' ')
  return {
    text: [student.demo && demoNotice, text, note].filter(Boolean).join(' '),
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
          title: (student.demo ? demoNotice + ' ' : '') + label.title + ' · ' + student.group,
          items: items.slice(0, 16),
          href: scheduleHref(shownDate),
        },
      ],
      sources: saved && !student.demo
        ? [
            {
              title: (language === 'en' ? "Official Moscow Polytech schedule" : 'Официальное расписание Московского Политеха'),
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

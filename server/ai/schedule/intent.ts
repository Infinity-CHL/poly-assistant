import {
  addCalendarDays,
  isoWeekday,
  parseCalendarDate,
} from '../../../src/shared/lib/moscow-date.ts'
import type { AssistantMetadata } from '../../../src/shared/lib/assistant-response.ts'

export type ScheduleTool =
  'get_schedule' | 'get_next_lesson' | 'get_exam_schedule' | 'get_free_time'
export interface ScheduleArgs {
  start: string
  end: string
  ordinal?: number
  firstExam?: boolean
}
export type ScheduleIntent =
  { name: ScheduleTool; args: ScheduleArgs } | 'clarify'

const day = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})
export const moscowDate = (now: Date) => day.format(now)

const months = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
]
const ordinals = [
  'перв',
  'втор',
  'трет',
  'четверт',
  'пят',
  'шест',
  'седьм',
  'восьм',
]

function namedDate(text: string, today: string) {
  const iso = /\b\d{4}-\d{2}-\d{2}\b/.exec(text)?.[0]
  if (iso) return iso
  const dotted = /\b(\d{1,2})\.(\d{2})(?:\.(\d{4}))?\b/.exec(text)
  const named =
    /(?:^|\s)(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:\s+(\d{4}))?/u.exec(
      text,
    )
  const match = dotted ?? named
  if (!match?.[1] || !match[2]) return undefined
  const month = dotted
    ? match[2]
    : String(months.indexOf(match[2]) + 1).padStart(2, '0')
  return (
    (match[3] ?? today.slice(0, 4)) +
    '-' +
    month +
    '-' +
    match[1].padStart(2, '0')
  )
}

export function scheduleIntent(
  query: string,
  now: Date,
  previous?: AssistantMetadata['context'],
): ScheduleIntent | undefined {
  const text = query.toLowerCase().replaceAll('ё', 'е').trim()
  const contextualOrdinal =
    previous?.date &&
    /^(?:а\s+)?(?:во сколько|когда|где|кто ведет|аудитория)\s/u.test(text)
  const ordinalWord =
    (/(?:^|\s)(перв\p{L}*|втор\p{L}*|трет\p{L}*|четверт\p{L}*|пят\p{L}*|шест\p{L}*|седьм\p{L}*|восьм\p{L}*|[1-8](?:-я|-ой)?)\s+пар/u.exec(
      text,
    ) ??
      (contextualOrdinal
        ? /(?:^|\s)(перв\p{L}*|втор\p{L}*|трет\p{L}*|четверт\p{L}*|пят\p{L}*|шест\p{L}*|седьм\p{L}*|восьм\p{L}*|[1-8](?:-я|-ой)?)[?!.\s]*$/u.exec(
            text,
          )
        : null))?.[1]
  const ordinal = ordinalWord
    ? /^\d/.test(ordinalWord)
      ? Number(ordinalWord[0])
      : ordinals.findIndex((word) => ordinalWord.startsWith(word)) + 1
    : undefined
  const free =
    /(?:^|\s)ок(?:но|на|он)|свободн.{0,20}(?:врем|промежут|день|дни)|между\s+(?:пар|заняти)|когда.{0,20}свобод(?:ен|на)/u.test(
      text,
    )
  const exam =
    /экзамен|(?:экзаменационн.{0,8})?сесси[яию]/u.test(text) &&
    !/подготов|совет|стратег|как сда/u.test(text)
  const next = /(?:ближайш|следующ).{0,15}(?:пар[ауые]|заняти[ея])/u.test(text)
  const plainSchedule =
    /расписани|(?:^|\s)пар[ауые](?=$|\s|\p{P})|заняти[яе]|что у меня.{0,12}(?:сегодня|завтра|послезавтра)/u.test(
      text,
    )
  const follow = /^(?:а\s+)?(?:сегодня|завтра|послезавтра)[?!.\s]*$/u.test(text)
  const scheduleTopics = ['schedule', 'lesson', 'free_time']
  const scheduleFollow =
    follow && previous?.topic && scheduleTopics.includes(previous.topic)
  if (!free && !exam && !next && !ordinal && !plainSchedule && !scheduleFollow)
    return undefined
  if (
    /^(?:как|где)\s+(?:посмотреть|найти|открыть|проверить)\s+расписани/u.test(
      text,
    ) &&
    !free &&
    !ordinal
  )
    return undefined
  // This task reads the student's confirmed selection only.
  if (/\b\d{3}-\d{3}\b|друг(?:ая|ой|ую)\s+групп/u.test(text)) return 'clarify'

  const today = moscowDate(now)
  const explicit = namedDate(text, today)
  const relative = text.includes('послезавтра')
    ? addCalendarDays(today, 2)
    : text.includes('завтра')
      ? addCalendarDays(today, 1)
      : text.includes('вчера')
        ? addCalendarDays(today, -1)
        : text.includes('сегодня')
          ? today
          : undefined
  const week = /недел/u.test(text)
  if (
    ordinal &&
    !explicit &&
    !relative &&
    (week ||
      (previous?.periodEnd &&
        previous.date &&
        previous.periodEnd !== addCalendarDays(previous.date, 1)))
  )
    return 'clarify'
  const dayPattern =
    /(?:в|во)\s+(понедельник|вторник|среду|четверг|пятницу|субботу|воскресенье)/u
  const weekday = dayPattern.exec(text)?.[1]
  const dayIndex = weekday
    ? [
        'понедельник',
        'вторник',
        'среду',
        'четверг',
        'пятницу',
        'субботу',
        'воскресенье',
      ].indexOf(weekday) + 1
    : 0
  if (
    ordinal &&
    !explicit &&
    !relative &&
    !dayIndex &&
    !previous?.date &&
    /^а\s/u.test(text)
  )
    return 'clarify'
  let start =
    explicit ??
    relative ??
    (ordinal ? previous?.date : undefined) ??
    (dayIndex
      ? addCalendarDays(today, (dayIndex - isoWeekday(today) + 7) % 7)
      : today)
  try {
    parseCalendarDate(start)
  } catch {
    return 'clarify'
  }
  if (week)
    start = addCalendarDays(
      start,
      1 -
        isoWeekday(start) +
        (/следующ/u.test(text) ? 7 : /прошл/u.test(text) ? -7 : 0),
    )
  const name =
    free || (scheduleFollow && previous?.topic === 'free_time')
      ? 'get_free_time'
      : exam || (scheduleFollow && previous?.tool === 'get_exam_schedule')
        ? 'get_exam_schedule'
        : next && !ordinal
          ? 'get_next_lesson'
          : 'get_schedule'
  const end = addCalendarDays(
    start,
    name === 'get_exam_schedule' && !explicit && !relative && !week && !ordinal
      ? 120
      : week
        ? 7
        : name === 'get_next_lesson'
          ? 7
          : 1,
  )
  return {
    name,
    args: {
      start,
      end,
      ...(ordinal ? { ordinal } : {}),
      ...(name === 'get_exam_schedule' && /перв/u.test(text)
        ? { firstExam: true }
        : {}),
    },
  }
}

export function validateScheduleArgs(
  value: unknown,
  expected: ScheduleArgs,
): ScheduleArgs | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined
  const args = value as Record<string, unknown>
  if (
    Object.keys(args).some(
      (key) => !['start', 'end', 'ordinal', 'firstExam'].includes(key),
    ) ||
    args.start !== expected.start ||
    args.end !== expected.end ||
    args.ordinal !== expected.ordinal ||
    args.firstExam !== expected.firstExam
  )
    return undefined
  return expected
}

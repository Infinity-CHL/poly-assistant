import {
  addCalendarDays,
  parseCalendarDate,
} from '../../../src/shared/lib/moscow-date.ts'
import type { AssistantMetadata } from '../../../src/shared/lib/assistant-response.ts'
import { isScheduleDateOnly, resolveSchedulePeriod } from './dates.ts'

export type ScheduleTool =
  'get_schedule' | 'get_next_lesson' | 'get_exam_schedule' | 'get_free_time'
export interface ScheduleArgs {
  start: string
  end: string
  ordinal?: number
  firstExam?: boolean
  group?: string
  hours?: { start: string; end: string }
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

const ordinalExpression = String.raw`((?:перв|втор|четверт|пят|шест|седьм|восьм)(?:ая|ую|ой|ое|ый|ого|ому|ом|ые|ых)|трет(?:ья|ью|ьей|ий|ьего|ьему|ьем|ье)|[1-8](?:-я|-ой)?)`
const ordinalLesson = new RegExp(
  String.raw`(?:^|\s)${ordinalExpression}\s+пар(?:а|у|е|ы|ой)?(?!\p{L})`,
  'u',
)
const ordinalOnly = new RegExp(
  String.raw`(?:^|\s)${ordinalExpression}[?!.\s]*$`,
  'u',
)

export function scheduleIntent(
  query: string,
  now: Date,
  previous?: AssistantMetadata['context'],
): ScheduleIntent | undefined {
  const normalized = query.toLowerCase().replaceAll('ё', 'е').trim()
  const text = /\b(?:schedule|classes|class|lessons?|exams?|free time|tomorrow|today|week)\b/u.test(normalized) && !/^(?:explain|define|what is|how to prepare)\b/u.test(normalized)
    ? normalized
      .replace(/\bday after tomorrow\b/gu, 'послезавтра')
      .replace(/\btomorrow\b/gu, 'завтра')
      .replace(/\btoday\b/gu, 'сегодня')
      .replace(/\bnext week\b/gu, 'на следующей неделе')
      .replace(/\blast week\b/gu, 'на прошлой неделе')
      .replace(/\bthis week\b/gu, 'на этой неделе')
      .replace(/\bnext (?:class|lesson)\b/gu, 'ближайшая пара')
      .replace(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth) (?:class|lesson)\b/gu, (_, word: string) => String(['first','second','third','fourth','fifth','sixth','seventh','eighth'].indexOf(word) + 1) + ' пара')
      .replace(/\bfirst exams?\b/gu, 'первый экзамен')
      .replace(/\bexams?\b/gu, 'экзамен')
      .replace(/\bfree time\b/gu, 'свободное время')
      .replace(/\b(?:schedule|classes|class|lessons?)\b/gu, 'расписание')
      .replace(/^(?:and |what about )?(сегодня|завтра|послезавтра)[?.!]*$/u, '$1')
    : normalized.replace(/(?:^|(?<=\s))расп(?=\s|$)/gu, 'расписание')
  const contextualOrdinal =
    previous?.date &&
    /^(?:а\s+)?(?:во сколько|когда|где|кто ведет|аудитория)\s/u.test(text)
  const ordinalWord =
    (ordinalLesson.exec(text) ??
      (contextualOrdinal ? ordinalOnly.exec(text) : null))?.[1]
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
  const today = moscowDate(now)
  const period = resolveSchedulePeriod(text, today)
  const plainSchedule =
    /расписани|(?:^|\s)пар(?:[ауые]|ой)?(?=$|\s|\p{P})|заняти[яей]/u.test(text) ||
    (Boolean(period) && /что у меня/u.test(text))
  const follow = isScheduleDateOnly(text)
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
  const groupMentions = [...text.matchAll(/\b(\d{3})[\s\p{Pd}]?(\d{3})\b/gu)]
  const group = groupMentions[0] && groupMentions[0][1] + '-' + groupMentions[0][2]
  if (groupMentions.length > 1 || (!group && /групп(?:а|ы|е|у|ой)|\bgroup\b/u.test(text)))
    return 'clarify'

  const times = [...text.matchAll(/(?<!\d)(\d{1,2}):(\d{2})(?!\d)/gu)]
  const hours = times.map((match) => match[1]?.padStart(2, '0') + ':' + match[2])
  if (hours.length && (hours.length !== 2 ||
    hours.some((value) => !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) ||
    hours[0]! >= hours[1]! || !/(?:до|по|to)\s+\d{1,2}:\d{2}/u.test(text))) return 'clarify'

  if (period === 'clarify') return 'clarify'
  if (
    ordinal &&
    (period
      ? period.end !== addCalendarDays(period.start, 1)
      : previous?.periodEnd &&
        previous.date &&
        previous.periodEnd !== addCalendarDays(previous.date, 1))
  )
    return 'clarify'
  if (ordinal && !period && !previous?.date && /^а\s/u.test(text))
    return 'clarify'
  const start = period?.start ?? (ordinal ? previous?.date : undefined) ?? today
  try {
    parseCalendarDate(start)
  } catch {
    return 'clarify'
  }
  const name =
    free || (scheduleFollow && previous?.topic === 'free_time')
      ? 'get_free_time'
      : exam || (scheduleFollow && previous?.tool === 'get_exam_schedule')
        ? 'get_exam_schedule'
        : next && !ordinal && !period
          ? 'get_next_lesson'
          : 'get_schedule'
  const end = period?.end ?? addCalendarDays(
    start,
    name === 'get_exam_schedule' && !ordinal
      ? 120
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
      ...(group && { group }),
      ...(hours.length === 2 && { hours: { start: hours[0]!, end: hours[1]! } }),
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

import {
  addCalendarDays,
  isoWeekday,
} from '../../../src/shared/lib/moscow-date.ts'
import { validCalendarDate } from '../../../src/shared/lib/data-validation.ts'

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
const weekdays = [
  'понедельник(?:а|е)?',
  'вторник(?:а|е)?',
  'сред(?:а|у|е|ы)',
  'четверг(?:а|е)?',
  'пятниц(?:а|у|е|ы)',
  'суббот(?:а|у|е|ы)',
  'воскресень(?:е|я|ю)',
]
const englishWeekdays = 'monday tuesday wednesday thursday friday saturday sunday'.split(' ')
const englishWeekdayExpression = String.raw`(?:(this|next|last)\s+)?(${englishWeekdays.join('|')})`
const dayWord = weekdays.join('|')
const qualifier = 'эт(?:от|а|у|ом|ой|ого|ому|о)|следующ(?:ий|ая|ую|ее|ем|ей|его|ему)|прошл(?:ый|ая|ую|ое|ом|ой|ого|ому)'
const weekWord = 'недел(?:я|ю|е|и)'
const boundary = String.raw`(?<![\p{L}\d])`
const endBoundary = String.raw`(?![\p{L}\d])`
const weekdayExpression = String.raw`(?:(${qualifier})\s+)?(${dayWord})`
const weekExpression = String.raw`(?:(${qualifier})\s+)?${weekWord}`
const relativeAdjective = '(?:ий|яя|ее|ие|его|ему|ем|юю|ей|их|ими|им)'
const dayCount = /(?:на\s+следующ\p{L}*\s+|\bnext\s+)(\d{1,3})\s+(?:день|дня|дней|days?)(?!\p{L})/u
const dateRange = /(?:^|\s)(?:с|from)\s+(.+?)\s+(?:по|до|through|to)\s+(.+)$/u
const relativeExpression = `позавчера|(?:вчера|сегодня|послезавтра|завтра)(?:шн${relativeAdjective})?`
const isoExpression = String.raw`\d{4}-\d{2}-\d{2}`
const dottedExpression = String.raw`(\d{1,2})\.(\d{2})(?:\.(\d{4}))?`
const namedExpression = String.raw`(\d{1,2})\s+(${months.join('|')})(?:\s+(\d{4}))?`
const afterDaysExpression = String.raw`через\s+(\d{1,3})\s+(?:день|дня|дней)`
const matching = (expression: string) =>
  new RegExp(boundary + '(?:' + expression + ')' + endBoundary, 'gu')
const onlyDate = new RegExp(
  String.raw`^(?:а\s+)?(?:(?:на|в|во)\s+)?(?:${weekdayExpression}(?:\s+${weekExpression})?|${weekExpression}|${relativeExpression}|${isoExpression}|${dottedExpression}|${namedExpression}|${afterDaysExpression})[?!.\s]*$`,
  'u',
)

export function isScheduleDateOnly(query: string) {
  const text = query.toLowerCase().replaceAll('ё', 'е').trim()
  return onlyDate.test(text) ||
    new RegExp(String.raw`^(?:(?:and|what about)\s+)?(?:on\s+)?${englishWeekdayExpression}[?!.\s]*$`, 'u').test(text) ||
    /^(?:а\s+)?(?:(?:на\s+)?выходных|через\s+(?:неделю|месяц))[?!.\s]*$/u.test(text)
}

const weekOffset = (word: string | undefined) =>
  word?.startsWith('следующ') ? 7 : word?.startsWith('прошл') ? -7 : 0

export type SchedulePeriod = { start: string; end: string }

// A bare weekday means its next occurrence, including today. A qualified
// weekday belongs to the ISO calendar week (Monday–Sunday) named by the user.
export function resolveSchedulePeriod(
  text: string,
  today: string,
): SchedulePeriod | 'clarify' | undefined {
  const count = dayCount.exec(text)
  if (count) {
    const days = Number(count[1])
    return days > 0 && days <= 120 ? { start: today, end: addCalendarDays(today, days) } : 'clarify'
  }
  const range = dateRange.exec(text)
  if (range?.[1] && range[2] && !range[1].includes(':')) {
    const start = resolveSchedulePeriod(range[1], today)
    const end = resolveSchedulePeriod(range[2], today)
    if (!start || !end || start === 'clarify' || end === 'clarify' ||
      start.end !== addCalendarDays(start.start, 1) || end.end !== addCalendarDays(end.start, 1)) return 'clarify'
    let last = end.start
    // A yearless end month can roll into the next year. Explicit years
    // and reversed dates within the same month always require clarification.
    if (last < start.start && !/\b\d{4}\b/.test(range[2]) && last.slice(5, 7) < start.start.slice(5, 7))
      last = String(Number(start.start.slice(0, 4)) + 1) + last.slice(4)
    if (!validCalendarDate(last) || last < start.start || last >= addCalendarDays(start.start, 120))
      return 'clarify'
    return { start: start.start, end: addCalendarDays(last, 1) }
  }
  const dates: string[] = []
  const weekMatches = [...text.matchAll(matching(weekExpression))]
  if (weekMatches.length > 1) return 'clarify'
  const week = weekMatches[0]
  const monday = addCalendarDays(today, 1 - isoWeekday(today))
  const weekStart = addCalendarDays(monday, weekOffset(week?.[1]))
  // Unsupported ranges must not silently become today's schedule.
  if (/(?:выходн\p{L}*|(?:начал[ое]|кон(?:ец|це)|середин[ае])\s+недел|(?:следующ|прошл|эт)\p{L}*\s+месяц)/u.test(text))
    return 'clarify'
  const afterDays = [...text.matchAll(matching(afterDaysExpression))]
  if (/(?:^|\s)через\s+(?:\d|недел|месяц|день|сут|пару|нескольк)/u.test(text) && !afterDays.length) return 'clarify'
  for (const match of afterDays) {
    const count = Number(match[1])
    if (count > 120) return 'clarify'
    dates.push(addCalendarDays(today, count))
  }
  for (const match of text.matchAll(matching(isoExpression))) dates.push(match[0])
  for (const match of text.matchAll(matching(dottedExpression))) {
    if (match[1] && match[2])
      dates.push((match[3] ?? today.slice(0, 4)) + '-' + match[2] + '-' + match[1].padStart(2, '0'))
  }
  for (const match of text.matchAll(matching(namedExpression))) {
    if (match[1] && match[2]) {
      const month = String(months.indexOf(match[2]) + 1).padStart(2, '0')
      dates.push((match[3] ?? today.slice(0, 4)) + '-' + month + '-' + match[1].padStart(2, '0'))
    }
  }
  const offsets: Record<string, number> = {
    позавчера: -2,
    вчера: -1,
    сегодня: 0,
    завтра: 1,
    послезавтра: 2,
  }
  for (const match of text.matchAll(matching(relativeExpression))) {
    const offset = offsets[match[0].replace(/шн(?:ий|яя|ее|ие|его|ему|ем|юю|ей|их|ими|им)$/u, '')]
    if (offset !== undefined) dates.push(addCalendarDays(today, offset))
  }
  const days = [...text.matchAll(matching(weekdayExpression))]
  const englishDays = [...text.matchAll(matching(englishWeekdayExpression))]
  if (days.length + englishDays.length > 1) return 'clarify'
  for (const match of englishDays) {
    const index = englishWeekdays.indexOf(match[2] ?? '') + 1
    const offset = match[1] === 'next' ? 7 : match[1] === 'last' ? -7 : 0
    if (match[1] && week?.[1] && offset !== weekOffset(week[1])) return 'clarify'
    dates.push(match[1] || week
      ? addCalendarDays(monday, (match[1] ? offset : weekOffset(week?.[1])) + index - 1)
      : addCalendarDays(today, (index - isoWeekday(today) + 7) % 7))
  }
  for (const match of days) {
    const index = weekdays.findIndex((pattern) => new RegExp('^(?:' + pattern + ')$', 'u').test(match[2] ?? '')) + 1
    if (!index) return 'clarify'
    const modifier = match[1]
    if (modifier && week?.[1] && weekOffset(modifier) !== weekOffset(week[1]))
      return 'clarify'
    dates.push(
      modifier || week
        ? addCalendarDays(monday, weekOffset(modifier ?? week?.[1]) + index - 1)
        : addCalendarDays(today, (index - isoWeekday(today) + 7) % 7),
    )
  }
  if (dates.some((date) => !validCalendarDate(date))) return 'clarify'
  if (new Set(dates).size > 1 || (week && dates.length && !days.length && !englishDays.length)) return 'clarify'
  const date = dates[0]
  if (date) return { start: date, end: addCalendarDays(date, 1) }
  if (week) return { start: weekStart, end: addCalendarDays(weekStart, 7) }
}

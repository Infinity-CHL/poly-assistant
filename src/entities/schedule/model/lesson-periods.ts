import { validCalendarDate, validTimestamp } from '@/shared/lib/data-validation'
import { moscowDay } from '@/shared/lib/student-date'

const compactDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})
const fullDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

export function lessonPeriodLabels(periods: unknown, startsAt: unknown) {
  if (!Array.isArray(periods) || !validTimestamp(startsAt)) return []
  const day = moscowDay(new Date(startsAt))
  const labels = new Map<string, string>()
  for (const period of periods) {
    if (!period || typeof period !== 'object') continue
    const { from, through } = period
    if (
      !validCalendarDate(from) ||
      !validCalendarDate(through) ||
      day < from ||
      day > through
    )
      continue
    const format =
      from.slice(0, 4) === through.slice(0, 4) ? compactDate : fullDate
    const start = format.format(new Date(from + 'T00:00:00Z'))
    const end = format.format(new Date(through + 'T00:00:00Z'))
    labels.set(
      from + '/' + through,
      from === through ? start : start + ' — ' + end,
    )
  }
  return [...labels]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, label]) => label)
}

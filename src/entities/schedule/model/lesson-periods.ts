import { validCalendarDate, validTimestamp } from '@/shared/lib/data-validation'
import { moscowDay } from '@/shared/lib/student-date'

function dateFormats(locale: string) {
const compact = new Intl.DateTimeFormat(locale, {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
})
const full = new Intl.DateTimeFormat(locale, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

return { compact, full }
}

const periodFormats = { ru: dateFormats('ru-RU'), en: dateFormats('en-GB') }

export function lessonPeriodLabels(periods: unknown, startsAt: unknown, language: 'ru' | 'en' = 'ru') {
  const { compact, full } = periodFormats[language]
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
      from.slice(0, 4) === through.slice(0, 4) ? compact : full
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

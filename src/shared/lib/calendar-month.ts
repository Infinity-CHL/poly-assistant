import {
  addCalendarDays,
  isoWeekday,
  parseCalendarDate,
} from './moscow-date.ts'

export function calendarMonth(day: string) {
  return day.slice(0, 7) + '-01'
}

export function shiftCalendarMonth(day: string, offset: number) {
  const date = new Date(parseCalendarDate(calendarMonth(day)))
  date.setUTCMonth(date.getUTCMonth() + offset)
  const start = date.toISOString().slice(0, 10)
  const next = new Date(date)
  next.setUTCMonth(next.getUTCMonth() + 1)
  const last = Number(
    addCalendarDays(next.toISOString().slice(0, 10), -1).slice(-2),
  )
  return addCalendarDays(start, Math.min(Number(day.slice(-2)), last) - 1)
}

export function calendarWeeks(day: string) {
  const month = calendarMonth(day)
  const first = addCalendarDays(month, 1 - isoWeekday(month))
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, index) =>
      addCalendarDays(first, week * 7 + index),
    ),
  )
}

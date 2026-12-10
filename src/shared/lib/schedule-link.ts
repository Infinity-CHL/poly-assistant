import { validCalendarDate } from './data-validation.ts'

const path = '/schedule'
const prefix = path + '?date='

export function scheduleHref(date: unknown): string {
  return validCalendarDate(date) ? prefix + date : path
}

// Only the canonical internal route and one valid calendar date are accepted.
export function isScheduleHref(value: unknown): boolean {
  return value === path ||
    (typeof value === 'string' &&
      value.startsWith(prefix) &&
      validCalendarDate(value.slice(prefix.length)))
}

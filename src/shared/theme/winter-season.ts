import { moscowDay } from '../lib/student-date.ts'

// The academic calendar and seasonal switch use the same Moscow day.
export function winterActive(now: Date, enabled: boolean) {
  const monthDay = moscowDay(now).slice(5)
  return enabled && (monthDay >= '12-01' || monthDay <= '01-08')
}

import { readUuid } from '../../../shared/lib/data-validation.ts'
import { taskViewHref } from '../../../shared/lib/task-view-link.ts'

export function readTaskReminder(key: unknown) {
  if (typeof key !== 'string' || key.length > 120) return undefined
  const parts = /^task:([^:]+):(-?\d{1,12}(?:\.\d{1,6})?):(soon|late)$/u.exec(key)
  if (!parts || !readUuid(parts[1])) return undefined
  const time = Number(parts[2]) * 1000
  if (!Number.isFinite(time) || Math.abs(time) > 8.64e15) return undefined
  return {
    kind: parts[3] === 'late' ? 'late' as const : 'soon' as const,
    deadline: new Date(time).toISOString(),
    href: taskViewHref(parts[3] === 'late' ? 'overdue' : 'soon'),
  }
}

export function localizedTaskReminderBody(body: string, deadline: string, locale: string) {
  // Only rewrite the suffix emitted by refresh_student_notifications. User
  // titles and unrelated notification content remain unmodified.
  const suffix = / · \d{2}\.\d{2}\.\d{4} \d{2}:\d{2} \(МСК\)$/u.exec(body)
  if (!suffix) return body
  const formatted = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Moscow',
  }).format(new Date(deadline))
  return body.slice(0, suffix.index) + ' · ' + formatted + ' (MSK)'
}

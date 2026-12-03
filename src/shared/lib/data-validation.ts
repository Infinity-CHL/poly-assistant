import { parseCalendarDate } from './moscow-date.ts'

export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

export function readUuid(value: unknown) {
  return typeof value === 'string' && uuidPattern.test(value)
    ? value.toLowerCase()
    : null
}

export function readText(value: unknown, max: number) {
  if (typeof value !== 'string' || value.includes('\0')) return null
  const text = value.trim()
  return text && [...text].length <= max ? text : null
}

export function validCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || value.startsWith('0000-')) return false
  try {
    parseCalendarDate(value)
    return true
  } catch {
    return false
  }
}

export function validTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 35) return false
  const date =
    /^(\d{4}-\d{2}-\d{2})[T ](?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
      value,
    )?.[1]
  return validCalendarDate(date) && Number.isFinite(Date.parse(value))
}

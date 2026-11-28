export type ScheduleAvailability =
  'loading' | 'error' | 'not_imported' | 'no_lessons' | 'stale' | 'available'

export function scheduleAvailability({
  pending,
  failed,
  syncedAt,
  entries,
  now,
}: {
  pending: boolean
  failed: boolean
  syncedAt?: string
  entries: number
  now: number
}): ScheduleAvailability {
  if (pending) return 'loading'
  if (failed) return 'error'
  if (!syncedAt) return entries ? 'available' : 'not_imported'
  if (now - Date.parse(syncedAt) > 7 * 86_400_000) return 'stale'
  return entries ? 'available' : 'no_lessons'
}

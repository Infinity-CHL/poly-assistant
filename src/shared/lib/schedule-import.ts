export type ImportedScheduleMode = 'regular' | 'session'
export type ScheduleImportStatus =
  'loading' | 'available' | 'stale' | 'unavailable' | 'missing'

export interface ScheduleModeStatus {
  status: ScheduleImportStatus
  syncedAt?: string
  changedAt?: string
  sourceUnavailable?: boolean
}

export type GroupScheduleStatus = Record<
  ImportedScheduleMode,
  ScheduleModeStatus
>

export const scheduleImportModes = ['regular', 'session'] as const

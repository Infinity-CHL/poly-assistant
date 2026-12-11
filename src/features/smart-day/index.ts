import { useQuery } from '@tanstack/react-query'
import { scheduleQueries, type ScheduleSelection } from '@/entities/schedule'
import { readableQueryData } from '@/shared/api/query-errors'
import { addCalendarDays } from '@/shared/lib/moscow-date'
import { scheduleDayState, semesterEvents, semesterHorizon } from '@/shared/lib/smart-day'

export function useSemesterSchedule(owner: string, selection: ScheduleSelection, day: string, now: number) {
  const enabled = Boolean(owner && selection.groupId)
  const { groupId, subgroupId } = selection
  const scope = useQuery({ ...scheduleQueries.lastSync(owner, groupId, 'session'), enabled })
  const lessons = useQuery({
    ...scheduleQueries.session(owner, selection, day, addCalendarDays(day, semesterHorizon)),
    enabled,
  })
  const coverage = readableQueryData(scope)
  const rows = readableQueryData(lessons)
  return {
    events: semesterEvents(rows ?? [], subgroupId, now),
    checked: coverage?.last_synced_at,
    stale: Boolean(coverage && scheduleDayState([coverage], coverage.period_start, now) === 'stale'),
    pending: enabled && lessons.isPending,
    partial: Boolean(lessons.isError || scope.isError || !coverage),
    retry: () => void Promise.all([lessons.refetch(), scope.refetch()]),
  }
}

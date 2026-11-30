import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { scheduleQueries, type ScheduleSelection } from '@/entities/schedule'
import { tasksQuery } from '@/entities/task'
import { Calendar, type CalendarMark } from '@/shared/ui/calendar'
import { readableQueryData } from '@/shared/api/query-errors'
import { shiftCalendarMonth } from '@/shared/lib/calendar-month'
import { moscowDay } from '@/shared/lib/student-date'

export function StudyCalendar({
  owner,
  selection,
  ...props
}: {
  owner: string
  selection?: ScheduleSelection
  value?: string
  today: string
  onChange: (day: string) => void
  label?: string
  compact?: boolean
}) {
  const [month, setMonth] = useState<string | null>(null)
  const start = month ?? props.today.slice(0, 7) + '-01'
  const end = shiftCalendarMonth(start, 1)
  const lessons = useQuery({
    ...scheduleQueries.month(owner, selection ?? { groupId: '' }, start, end),
    enabled: Boolean(owner && selection?.groupId && month),
  })
  const tasks = useQuery({
    ...tasksQuery(owner),
    enabled: Boolean(owner && month),
  })
  const indicators = new Map<string, Set<CalendarMark>>()
  function mark(instant: string, type: CalendarMark) {
    if (!Number.isFinite(Date.parse(instant))) return
    const day = moscowDay(new Date(instant))
    if (day < start || day >= end) return
    const marks = indicators.get(day) ?? new Set<CalendarMark>()
    marks.add(type)
    indicators.set(day, marks)
  }
  for (const lesson of readableQueryData(lessons) ?? []) {
    if (lesson.starts_at && lesson.status === 'scheduled')
      mark(lesson.starts_at, lesson.in_session ? 'exam' : 'lesson')
  }
  for (const task of readableQueryData(tasks) ?? []) {
    if (task.due_at && task.status !== 'completed')
      mark(task.due_at, 'deadline')
  }
  return <Calendar {...props} onMonth={setMonth} indicators={indicators} />
}

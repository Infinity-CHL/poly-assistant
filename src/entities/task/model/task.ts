import type { Tables } from '@/shared/api/database.types'
import { taskDeadlinePhase } from '../../../shared/lib/task-deadlines.ts'

export type StudentTask = Tables<'tasks'>
export type TaskFilter = 'all' | 'active' | 'completed' | 'overdue'
export type TaskPriority = 'low' | 'normal' | 'high'

export const taskPriorities = {
  low: 'Низкий',
  normal: 'Обычный',
  high: 'Высокий',
} satisfies Record<TaskPriority, string>

export function isOverdue(
  task: Pick<StudentTask, 'status' | 'due_at'>,
  now: number,
) {
  return taskDeadlinePhase(task, now) === 'overdue'
}

export function matchesTaskFilter(
  task: Pick<StudentTask, 'status' | 'due_at'>,
  filter: TaskFilter,
  now: number,
) {
  switch (filter) {
    case 'all':
      return true
    case 'active':
      return task.status === 'pending' && !isOverdue(task, now)
    case 'completed':
      return task.status === 'completed'
    case 'overdue':
      return isOverdue(task, now)
  }
}

export function nearestDeadlines<
  T extends Pick<StudentTask, 'status' | 'due_at'>,
>(tasks: readonly T[], limit = 3) {
  return tasks
    .filter(
      (task): task is T & { due_at: string } =>
        task.status === 'pending' && task.due_at !== null && Number.isFinite(Date.parse(task.due_at)),
    )
    .sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at))
    .slice(0, limit)
}

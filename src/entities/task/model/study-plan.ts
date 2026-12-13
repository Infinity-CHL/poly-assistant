import { addCalendarDays } from '../../../shared/lib/moscow-date.ts'
import { moscowDay } from '../../../shared/lib/student-date.ts'
import { taskDeadlinePhase, taskDeadlineSummary } from '../../../shared/lib/task-deadlines.ts'
import type { TaskView } from '../../../shared/lib/task-view-link.ts'
import {
  isOverdue,
  matchesTaskFilter,
  type StudentTask,
  type TaskFilter,
  type TaskPriority,
} from './task.ts'

export const taskGroups = {
  overdue: 'Просроченные',
  today: 'Сегодня',
  tomorrow: 'Завтра',
  upcoming: 'Предстоящие',
  undated: 'Без срока',
  completed: 'Выполненные',
} as const

type TaskGroup = keyof typeof taskGroups
export type StudyPlanDeadline = Exclude<TaskGroup, 'completed'> | 'all' | 'soon'
export type StudyPlanStatus = TaskFilter
export interface StudyPlanFilters {
  status: StudyPlanStatus
  deadline: StudyPlanDeadline
  priority: TaskPriority | 'all'
  search: string
}

export const defaultStudyPlanFilters: StudyPlanFilters = {
  status: 'all',
  deadline: 'all',
  priority: 'all',
  search: '',
}

export function filtersForTaskView(view?: TaskView): StudyPlanFilters {
  switch (view) {
    case 'completed': return { ...defaultStudyPlanFilters, status: 'completed' }
    case 'active': return { ...defaultStudyPlanFilters, status: 'active' }
    case 'overdue': return { ...defaultStudyPlanFilters, status: 'overdue' }
    case 'soon':
    case 'undated': return { ...defaultStudyPlanFilters, status: 'active', deadline: view }
    default: return { ...defaultStudyPlanFilters }
  }
}

type PlanningTask = Pick<
  StudentTask,
  'status' | 'due_at' | 'title' | 'priority'
>

function normalizeSearch(text: string) {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase('ru-RU')
    .replaceAll('ё', 'е')
    .trim()
    .replace(/\s+/gu, ' ')
}

export function makeStudyPlan<T extends PlanningTask>(
  tasks: readonly T[],
  filters: StudyPlanFilters,
  now: number,
) {
  const today = moscowDay(new Date(now))
  const tomorrow = addCalendarDays(today, 1)
  const search = normalizeSearch(filters.search)
  const sections: Record<TaskGroup, T[]> = {
    overdue: [],
    today: [],
    tomorrow: [],
    upcoming: [],
    undated: [],
    completed: [],
  }
  const counts = { active: 0, overdue: 0, completed: 0 }

  for (const task of tasks) {
    const overdue = isOverdue(task, now)
    const completed = task.status === 'completed'
    if (completed) counts.completed += 1
    else if (overdue) counts.overdue += 1
    else counts.active += 1

    if (
      !matchesTaskFilter(task, filters.status, now) ||
      (filters.priority !== 'all' && task.priority !== filters.priority) ||
      (search && !normalizeSearch(task.title).includes(search))
    )
      continue

    const due = task.due_at === null ? NaN : Date.parse(task.due_at)
    const date = Number.isFinite(due) ? moscowDay(new Date(due)) : undefined
    const deadline =
      date === undefined
        ? 'undated'
        : date === today
          ? 'today'
          : date === tomorrow
            ? 'tomorrow'
            : date > tomorrow
              ? 'upcoming'
              : 'past'
    if (
      filters.deadline === 'soon'
        ? taskDeadlinePhase(task, now) !== 'soon'
        : filters.deadline === 'overdue'
          ? !overdue
          : filters.deadline !== 'all' && deadline !== filters.deadline
    )
      continue

    const group = completed
      ? 'completed'
      : overdue || deadline === 'past'
        ? 'overdue'
        : deadline
    sections[group].push(task)
  }

  return {
    counts,
    deadlines: taskDeadlineSummary(tasks, now),
    groups: (Object.keys(taskGroups) as TaskGroup[]).flatMap((id) =>
      sections[id].length
        ? [{ id, title: taskGroups[id], tasks: sections[id] }]
        : [],
    ),
  }
}

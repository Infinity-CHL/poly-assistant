import {
  readText,
  validCalendarDate,
  validTimestamp,
} from './data-validation.ts'
import { moscowInstant } from './moscow-date.ts'
import { moscowClock, moscowDay } from './student-date.ts'

export const taskTitleLimit = 240
export const taskDescriptionLimit = 4000

export function readTaskTitle(value: unknown) {
  const title = readText(value, taskTitleLimit)
  return title && /[^\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Cc}]/u.test(title)
    ? title
    : null
}

export function isPastTaskDeadline(value: string | null | undefined, now: number) {
  return value != null && Date.parse(value) <= now
}

export function isTaskPriority(
  value: unknown,
): value is 'low' | 'normal' | 'high' {
  return value === 'low' || value === 'normal' || value === 'high'
}

export function isTaskStatus(value: unknown): value is 'pending' | 'completed' {
  return value === 'pending' || value === 'completed'
}

export function parseTaskEditor(input: {
  title: unknown
  description: unknown
  date: unknown
  clock: unknown
  priority: unknown
}, options: { now?: number; previousDue?: string | null } = {}) {
  const title = readTaskTitle(input.title)
  if (title === null)
    return {
      field: 'title',
      error: 'Введите название длиной до 240 символов.',
    } as const
  if (
    typeof input.description !== 'string' ||
    input.description.includes('\0') ||
    [...input.description.trim()].length > taskDescriptionLimit
  )
    return {
      field: 'description',
      error: 'Введите описание длиной до 4000 символов.',
    } as const
  if (!isTaskPriority(input.priority))
    return {
      field: 'priority',
      error: 'Выберите приоритет из списка.',
    } as const
  let due_at: string | null = null
  if (input.date !== '') {
    if (!validCalendarDate(input.date) || typeof input.clock !== 'string')
      return {
        field: 'due-time',
        error: 'Проверьте дату и время дедлайна.',
      } as const
    try {
      due_at = moscowInstant(input.date, input.clock)
      const previous = options.previousDue
      if (validTimestamp(previous) && moscowDay(new Date(previous)) === input.date &&
        moscowClock(previous) === input.clock)
        due_at = previous
    } catch {
      return {
        field: 'due-time',
        error: 'Проверьте дату и время дедлайна.',
      } as const
    }
  }
  if (
    due_at !== null &&
    Date.parse(due_at) !== Date.parse(options.previousDue ?? '') &&
    isPastTaskDeadline(due_at, options.now ?? Date.now())
  )
    return { field: 'due-time', error: 'deadline_past' } as const
  return {
    draft: {
      title,
      description: input.description.trim() || null,
      due_at,
      priority: input.priority,
    },
  }
}

export function validTaskChanges(input: {
  title?: unknown
  description?: unknown
  priority?: unknown
  due_at?: unknown
  status?: unknown
}) {
  return (
    Object.keys(input).length > 0 &&
    Object.keys(input).every((key) =>
      ['title', 'description', 'priority', 'due_at', 'status'].includes(key),
    ) &&
    (input.title === undefined || readTaskTitle(input.title) !== null) &&
    (input.description == null ||
      (typeof input.description === 'string' &&
        !input.description.includes('\0') &&
        [...input.description].length <= taskDescriptionLimit)) &&
    (input.priority === undefined || isTaskPriority(input.priority)) &&
    (input.due_at == null || validTimestamp(input.due_at)) &&
    (input.status === undefined || isTaskStatus(input.status))
  )
}

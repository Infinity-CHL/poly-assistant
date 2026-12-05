import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '../../../src/shared/api/database.types.ts'
import type { AssistantMetadata } from '../../../src/shared/lib/assistant-response.ts'
import {
  addCalendarDays,
  isoWeekday,
  moscowInstant,
} from '../../../src/shared/lib/moscow-date.ts'
import {
  isOverdue,
  taskPriorities,
  type StudentTask,
  type TaskPriority,
} from '../../../src/entities/task/model/task.ts'
import { readTaskTitle } from '../../../src/shared/lib/task-values.ts'
import { moscowDate } from '../schedule/intent.ts'

type Filter = 'active' | 'completed' | 'all' | 'urgent' | 'undated'
export type TaskIntent =
  | { name: 'get_tasks'; filter: Filter; search?: string }
  | { name: 'get_overdue_tasks' }
  | {
      name: 'get_upcoming_deadlines'
      range: 'today' | 'tomorrow' | 'week' | 'next_week' | 'upcoming'
    }

export interface TaskScope {
  start?: string
  end?: string
  id?: string
}

function deadlineScope(intent: TaskIntent, now: Date): TaskScope | undefined {
  if (intent.name !== 'get_upcoming_deadlines' || intent.range === 'upcoming')
    return undefined
  const date = moscowDate(now)
  const week = intent.range === 'week' || intent.range === 'next_week'
  const offset =
    intent.range === 'tomorrow'
      ? 1
      : week
        ? 1 - isoWeekday(date) + (intent.range === 'next_week' ? 7 : 0)
        : 0
  const start = addCalendarDays(date, offset)
  return { start, end: addCalendarDays(start, week ? 7 : 1) }
}

const clock = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  dateStyle: 'medium',
  timeStyle: 'short',
})
const rank: Record<TaskPriority, number> = { high: 0, normal: 1, low: 2 }

export function taskIntent(text: string): TaskIntent | undefined {
  if (
    /\b(?:javascript|typescript|python)\b|(?:математическ|логическ|олимпиадн|программирован).{0,25}задач/u.test(
      text,
    )
  )
    return undefined
  const named =
    /^(?:(?:найди|покажи|поищи|где)\s+(?:мою\s+)?задач[уае]\s+)(.+)$/iu.exec(
      text,
    )
  const search =
    named && readTaskTitle(named[1]?.replace(/^[«"„]|[»"“.?!]+$/gu, ''))
  if (search) return { name: 'get_tasks', filter: 'all', search }
  if (/просроч|пропустил.{0,16}дедлайн/u.test(text))
    return { name: 'get_overdue_tasks' }
  if (
    /в первую очередь|задач.{0,16}приоритет/u.test(text) ||
    (/срочн/u.test(text) && /задач|дедлайн/u.test(text))
  )
    return { name: 'get_tasks', filter: 'urgent' }
  if (/задач/u.test(text) && /без\s+(?:срока|дедлайна)/u.test(text))
    return { name: 'get_tasks', filter: 'undated' }
  if (
    /дедлайн|что.{0,30}(?:сдать|сдавать)|что.{0,24}(?:нужно |надо )сделать.{0,20}(?:сегодня|завтра|недел)/u.test(
      text,
    )
  ) {
    if (
      /справк|документ|деканат|общежити/u.test(text) &&
      !/мо[ия]|у меня|дедлайн/u.test(text)
    )
      return undefined
    const range = /завтра/u.test(text)
      ? 'tomorrow'
      : /сегодня/u.test(text)
        ? 'today'
        : /следующ.{0,10}недел/u.test(text)
          ? 'next_week'
          : /недел/u.test(text)
            ? 'week'
            : 'upcoming'
    return { name: 'get_upcoming_deadlines', range }
  }
  if (!/задач|учебн.{0,10}план/u.test(text)) return undefined
  if (/реши|объясни|придумай|пример|теорем|как решить/u.test(text))
    return undefined
  if (/выполненн|завершенн|сделанн/u.test(text))
    return { name: 'get_tasks', filter: 'completed' }
  return {
    name: 'get_tasks',
    filter: /все\s+(?:мои\s+)?задач/u.test(text) ? 'all' : 'active',
  }
}

export async function readTasks(
  client: SupabaseClient<Database>,
  owner: string,
  intent: TaskIntent,
  now: Date,
  signal: AbortSignal,
  scope = deadlineScope(intent, now),
) {
  const query = client
    .from('tasks')
    .select('id,title,due_at,priority,status')
    .eq('owner_id', owner)
    .abortSignal(signal)
  const nowIso = now.toISOString()
  const date = moscowDate(now)
  if (scope?.id) query.eq('id', scope.id)
  if (intent.name === 'get_tasks' && intent.search) {
    query.ilike('title', '%' + intent.search.replace(/[\\%_*]/gu, '\\$&') + '%')
  }
  if (scope?.start && scope.end)
    query
      .gte('due_at', moscowInstant(scope.start))
      .lt('due_at', moscowInstant(scope.end))
  if (intent.name === 'get_overdue_tasks') {
    query.eq('status', 'pending').lte('due_at', nowIso)
  } else if (intent.name === 'get_upcoming_deadlines') {
    query.eq('status', 'pending')
    if (intent.range === 'upcoming') query.gte('due_at', nowIso)
  } else if (intent.filter !== 'all') {
    query.eq('status', intent.filter === 'completed' ? 'completed' : 'pending')
    if (intent.filter === 'undated') query.is('due_at', null)
    if (intent.filter === 'urgent') {
      const before = moscowInstant(addCalendarDays(date, 2))
      query.or('priority.eq.high,due_at.lt.' + before)
    }
  }
  const { data, error } = await query
    .order('due_at', { ascending: true, nullsFirst: false })
    .order('id')
    .limit(101)
  if (error) throw error
  return data
}

type TaskRow = Pick<
  StudentTask,
  'id' | 'title' | 'priority' | 'status' | 'due_at'
>
export function taskAnswer(
  rows: TaskRow[],
  intent: TaskIntent,
  now: Date,
  scope = deadlineScope(intent, now),
) {
  const urgency = intent.name === 'get_tasks' && intent.filter === 'urgent'
  const nowMs = now.getTime()
  function priority(value: string): TaskPriority {
    return value === 'high' || value === 'low' ? value : 'normal'
  }
  function category(task: TaskRow) {
    if (isOverdue(task, nowMs)) return 0
    if (task.due_at && moscowDate(new Date(task.due_at)) === moscowDate(now))
      return 1
    return 2
  }
  const sorted = urgency
    ? [...rows].sort(
        (a, b) =>
          category(a) - category(b) ||
          rank[priority(a.priority)] - rank[priority(b.priority)] ||
          (a.due_at ?? '~').localeCompare(b.due_at ?? '~'),
      )
    : rows
  const title =
    intent.name === 'get_overdue_tasks'
      ? 'Просроченные задачи'
      : intent.name === 'get_upcoming_deadlines'
        ? 'Дедлайны'
        : urgency
          ? 'Приоритетные задачи'
          : 'Мои задачи'
  const empty =
    intent.name === 'get_overdue_tasks'
      ? 'Просроченных задач нет.'
      : intent.name === 'get_upcoming_deadlines'
        ? 'На выбранный период нет активных задач со сроком.'
        : urgency
          ? 'Нет просроченных задач, близких сроков или задач с высоким приоритетом.'
          : intent.name === 'get_tasks' && intent.search
            ? 'Задач с таким названием не нашлось.'
            : 'По этому фильтру задач нет.'
  const items = sorted.slice(0, 12).map((task) => ({
    title: task.title,
    detail: [
      task.due_at
        ? clock.format(new Date(task.due_at)) + ' (Москва)'
        : 'Без срока',
      'Приоритет: ' + taskPriorities[priority(task.priority)],
      task.status === 'completed'
        ? 'Выполнена'
        : isOverdue(task, nowMs)
          ? 'Просрочена'
          : 'Активна',
    ].join(' · '),
  }))
  const metadata: AssistantMetadata = {
    blocks: [{ type: 'tasks', title, items, href: '/tasks' }],
    sources: [],
    context: {
      topic: 'tasks',
      tool: intent.name,
      filter:
        intent.name === 'get_tasks'
          ? intent.filter
          : intent.name === 'get_upcoming_deadlines'
            ? intent.range
            : undefined,
      date: scope?.start,
      periodEnd: scope?.end,
      taskIds: sorted.slice(0, 12).map((task) => task.id),
    },
  }
  const count =
    rows.length > 12
      ? 'Показываю первые 12. Полный список в учебном плане.'
      : 'Подробности в карточке.'
  const text = !items.length
    ? scope?.id
      ? 'Эта задача больше недоступна.'
      : scope?.start && intent.name !== 'get_upcoming_deadlines'
        ? 'За этот период задач по фильтру нет.'
        : empty
    : urgency
      ? 'Начни с первой задачи в карточке. ' + (rows.length > 12 ? count : '')
      : intent.name === 'get_overdue_tasks'
        ? 'Есть незавершённые задачи с истёкшим сроком. ' + count
        : intent.name === 'get_upcoming_deadlines'
          ? 'На выбранный период есть активные дедлайны. ' + count
          : 'В учебном плане есть задачи по выбранному фильтру. ' + count
  return { text: text.trim(), metadata }
}

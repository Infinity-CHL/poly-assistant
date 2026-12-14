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
import { taskReminderWindowMs } from '../../../src/shared/lib/task-deadlines.ts'
import { taskViewHref, type TaskView } from '../../../src/shared/lib/task-view-link.ts'
import { moscowDate } from '../schedule/intent.ts'

type Filter = 'active' | 'incomplete' | 'completed' | 'all' | 'urgent' | 'undated'
export type TaskIntent =
  | { name: 'get_tasks'; filter: Filter; search?: string }
  | { name: 'get_overdue_tasks' }
  | {
      name: 'get_upcoming_deadlines'
      range: 'today' | 'tomorrow' | 'week' | 'next_week' | 'upcoming' | 'next_24h'
    }

export interface TaskScope {
  start?: string
  end?: string
  id?: string
}

function deadlineScope(intent: TaskIntent, now: Date): TaskScope | undefined {
  if (intent.name !== 'get_upcoming_deadlines' || intent.range === 'upcoming' || intent.range === 'next_24h')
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

const taskClock = (locale: string) => new Intl.DateTimeFormat(locale, {
  timeZone: 'Europe/Moscow',
  dateStyle: 'medium',
  timeStyle: 'short',
})
const rank: Record<TaskPriority, number> = { high: 0, normal: 1, low: 2 }

export function taskIntent(text: string): TaskIntent | undefined {
  if (/^(?:add|create|delete|update|complete|mark|move|rename|remove|clear|set|remind)\b/u.test(text)) return undefined
  const rollingWindow = /(?:ближайш\p{L}*|следующ\p{L}*)\s+(?:24\s*час\p{L}*|сутки)|\b(?:next|coming)\s+24\s*(?:hours?|hrs?)\b/u
  if (rollingWindow.test(text) && /задач|дедлайн|сдать|срок|\b(?:tasks?|deadlines?|due)\b/u.test(text)) {
    if (/поступлен|общежити|документ|заявлен|\b(?:admissions?|dormitory|application|documents?)\b/u.test(text) &&
      !/мо[ияе]\s+задач|у меня|\bmy tasks?\b/u.test(text)) return undefined
    return { name: 'get_upcoming_deadlines', range: 'next_24h' }
  }
  const englishSearch = /^\s*(?:find|show) (?:my )?task (.+)$/iu.exec(text)
  const title = englishSearch && readTaskTitle(englishSearch[1]?.replace(/^[«"“]|[»"”.?!]+$/gu, ''))
  if (title) return { name: 'get_tasks', filter: 'all', search: title }
  if (/\boverdue (?:tasks?|deadlines?)\b|\bwhat (?:is|am i) overdue\b/u.test(text)) return { name: 'get_overdue_tasks' }
  if (/\b(?:deadlines?|what is due|what's due)\b/u.test(text)) {
    const range = /\btomorrow\b/u.test(text) ? 'tomorrow' : /\btoday\b/u.test(text) ? 'today' : /\bnext week\b/u.test(text) ? 'next_week' : /\bthis week\b/u.test(text) ? 'week' : 'upcoming'
    return { name: 'get_upcoming_deadlines', range }
  }
  if (/\b(?:my|list|show) (?:my )?(?:urgent |completed |active |all )?tasks\b/u.test(text)) {
    const filter = /without (?:a )?(?:due date|deadline)/u.test(text) ? 'undated' : /\burgent\b/u.test(text) ? 'urgent' : /\bcompleted\b/u.test(text) ? 'completed' : /\ball\b/u.test(text) ? 'all' : 'active'
    return { name: 'get_tasks', filter }
  }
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
  allPages = false,
) {
  const query = client
    .from('tasks')
    .select('id,owner_id,title,due_at,priority,status')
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
    query.eq('status', 'pending').gt('due_at', nowIso)
    if (intent.range === 'next_24h')
      query.lte('due_at', new Date(now.getTime() + taskReminderWindowMs).toISOString())
  } else if (intent.filter !== 'all') {
    query.eq('status', intent.filter === 'completed' ? 'completed' : 'pending')
    if (intent.filter === 'undated') query.is('due_at', null)
    if (intent.filter === 'active') query.or('due_at.is.null,due_at.gt.' + nowIso)
    if (intent.filter === 'urgent') {
      const before = moscowInstant(addCalendarDays(date, 2))
      query.or('priority.eq.high,due_at.lt.' + before)
    }
  }
  const sorted = query
    .order('due_at', { ascending: true, nullsFirst: false })
    .order('id')
  if (!allPages) {
    const { data, error } = await sorted.limit(101)
    if (error) throw error
    return data
  }
  const rows = []
  const pageSize = 250
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await sorted.range(offset, offset + pageSize - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < pageSize) return rows
  }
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
  language: 'ru' | 'en' = 'ru',
) {
  const clock = taskClock(language === 'en' ? 'en-GB' : 'ru-RU')
  const priorities = language === 'en' ? { high: 'High', normal: 'Normal', low: 'Low' } : taskPriorities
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
      ? (language === 'en' ? "Overdue tasks" : 'Просроченные задачи')
      : intent.name === 'get_upcoming_deadlines'
        ? (intent.range === 'next_24h' ? (language === 'en' ? 'Deadlines in the next 24 hours' : 'Дедлайны в ближайшие 24 часа') : (language === 'en' ? "Deadlines" : 'Дедлайны'))
        : urgency
          ? (language === 'en' ? "Priority tasks" : 'Приоритетные задачи')
          : (language === 'en' ? "My tasks" : 'Мои задачи')
  const empty =
    intent.name === 'get_overdue_tasks'
      ? (language === 'en' ? "You have no overdue tasks." : 'Просроченных задач нет.')
      : intent.name === 'get_upcoming_deadlines'
        ? (language === 'en' ? "No active tasks are due in this period." : 'На выбранный период нет активных задач со сроком.')
        : urgency
          ? (language === 'en' ? "No tasks are overdue, due soon, or marked high priority." : 'Нет просроченных задач, близких сроков или задач с высоким приоритетом.')
          : intent.name === 'get_tasks' && intent.search
            ? (language === 'en' ? "No tasks match that title." : 'Задач с таким названием не нашлось.')
            : (language === 'en' ? "No tasks match this filter." : 'По этому фильтру задач нет.')
  const items = sorted.slice(0, 12).map((task) => ({
    title: task.title,
    detail: [
      task.due_at
        ? clock.format(new Date(task.due_at)) + (language === 'en' ? " (Moscow)" : ' (Москва)')
        : (language === 'en' ? "No due date" : 'Без срока'),
      (language === 'en' ? "Priority: " : 'Приоритет: ') + priorities[priority(task.priority)],
      task.status === 'completed'
        ? (language === 'en' ? "Completed" : 'Выполнена')
        : isOverdue(task, nowMs)
          ? (language === 'en' ? "Overdue" : 'Просрочена')
          : (language === 'en' ? "Active" : 'Активна'),
    ].join(' · '),
  }))
  // Relative views are evaluated again when opened. Never imply that a
  // historical card is an immutable list, and do not encode task titles in URLs.
  let view: TaskView | undefined
  if (!scope?.start && !scope?.id) {
    if (intent.name === 'get_overdue_tasks') view = 'overdue'
    else if (intent.name === 'get_upcoming_deadlines' && intent.range === 'next_24h') view = 'soon'
    else if (intent.name === 'get_tasks' && !intent.search &&
      (intent.filter === 'active' || intent.filter === 'completed' || intent.filter === 'undated'))
      view = intent.filter
  }
  const metadata: AssistantMetadata = {
    blocks: [{ type: 'tasks', title, items, href: taskViewHref(view) }],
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
      ? (language === 'en' ? "Showing the first 12. Open Study plan for the full list." : 'Показываю первые 12. Полный список в учебном плане.')
      : (language === 'en' ? "See the card for details." : 'Подробности в карточке.')
  const text = !items.length
    ? scope?.id
      ? (language === 'en' ? "This task is no longer available." : 'Эта задача больше недоступна.')
      : scope?.start && intent.name !== 'get_upcoming_deadlines'
        ? (language === 'en' ? "No tasks match this filter in the selected period." : 'За этот период задач по фильтру нет.')
        : empty
    : urgency
      ? (language === 'en' ? "Start with the first task in the card. " : 'Начни с первой задачи в карточке. ') + (rows.length > 12 ? count : '')
      : intent.name === 'get_overdue_tasks'
        ? (language === 'en' ? "Some unfinished tasks are overdue. " : 'Есть незавершённые задачи с истёкшим сроком. ') + count
        : intent.name === 'get_upcoming_deadlines'
          ? (language === 'en' ? "Some active tasks are due in this period. " : 'На выбранный период есть активные дедлайны. ') + count
          : (language === 'en' ? "Some tasks in your study plan match this filter. " : 'В учебном плане есть задачи по выбранному фильтру. ') + count
  return { text: text.trim(), metadata }
}

import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../../src/shared/api/database.types.ts'
import { object } from '../../../src/shared/lib/assistant-response.ts'
import { unsupportedAction } from '../context.ts'
import { campusAnswer, campusIntent, type CampusIntent } from './campuses.ts'
import {
  readTasks,
  taskAnswer,
  taskIntent,
  type TaskIntent,
  type TaskScope,
} from './tasks.ts'

type Definition = { name: string; description: string; parameters: object }
type Provider = {
  selectFunction(
    model: string,
    functions: Definition[],
    prompt: string,
    signal: AbortSignal,
  ): Promise<{ name: unknown; args: unknown } | undefined>
}

function definition(
  name: string,
  description: string,
  filters?: readonly string[],
) {
  return {
    name,
    description,
    parameters: {
      type: 'object',
      properties: filters
        ? {
            filter: {
              type: 'string',
              enum: filters,
              description: 'Фильтр из запроса',
            },
          }
        : {},
      required: filters ? ['filter'] : [],
    },
  }
}
const tasks = [
  definition(
    'get_tasks',
    'Список задач, в том числе выполненные, срочные и задачи без срока',
    ['active', 'completed', 'all', 'urgent', 'undated'],
  ),
  definition('get_upcoming_deadlines', 'Задачи с дедлайном на нужный период', [
    'today',
    'tomorrow',
    'week',
    'next_week',
    'upcoming',
    'next_24h',
  ]),
  definition('get_overdue_tasks', 'Уже просроченные незавершённые задачи'),
]
const campuses = [
  definition('find_campus', 'Найти кампус или показать список кампусов'),
  definition(
    'get_campus_details',
    'Показать адрес и маршрут до конкретного кампуса',
  ),
]

export type StudentFollowUp =
  { campus: CampusIntent } | { task: TaskIntent; scope?: TaskScope }

export function createStudentIntelligence(
  url: URL,
  publishableKey: string,
  provider: Provider,
  model: string,
) {
  return async function (
    owner: string,
    token: string,
    query: string,
    signal: AbortSignal,
    followUp?: StudentFollowUp,
    language: 'ru' | 'en' = 'ru',
  ) {
    const text = query.toLocaleLowerCase('ru').replaceAll('ё', 'е')
    const refusal = unsupportedAction(query, language)
    if (refusal) return { text: refusal }
    const campus = followUp
      ? 'campus' in followUp
        ? followUp.campus
        : undefined
      : campusIntent(text)
    // A room code is resolved from the verified directory, not model output.
    if (campus?.roomLookup) {
      signal.throwIfAborted()
      return campusAnswer(campus, language)
    }
    const task = followUp
      ? 'task' in followUp
        ? followUp.task
        : undefined
      : campus
        ? undefined
        : taskIntent(text)
    const scope = followUp && 'task' in followUp ? followUp.scope : undefined
    if (!task && !campus) return undefined
    const filter =
      task?.name === 'get_tasks'
        ? task.filter
        : task?.name === 'get_upcoming_deadlines'
          ? task.range
          : undefined
    const prompt = campus
      ? campus.name === 'find_campus'
        ? 'Найти кампус или показать список доступных кампусов.'
        : 'Показать адрес конкретного кампуса и маршрут до него.'
      : task?.name === 'get_overdue_tasks'
        ? 'Показать просроченные задачи.'
        : task?.name === 'get_upcoming_deadlines'
          ? 'Показать дедлайны на период ' + filter + '.'
          : 'Показать список личных задач с фильтром ' + filter + '.'

    const requested = task?.name ?? campus?.name
    const toolSignal = AbortSignal.any([signal, AbortSignal.timeout(8_000)])
    const choice = task?.name === 'get_upcoming_deadlines' && task.range === 'next_24h'
      ? undefined
      : await provider.selectFunction(model, campus ? campuses : tasks, prompt, toolSignal).catch(() => undefined)
    signal.throwIfAborted()
    const args = object(choice?.args)
    // The model may select the tool. Scope and filters remain bound to the server's parsed request.
    const valid =
      choice?.name === requested &&
      Boolean(
        choice?.args &&
        typeof choice.args === 'object' &&
        !Array.isArray(choice.args),
      ) &&
      Object.keys(args).length === (filter ? 1 : 0) &&
      args.filter === filter
    const selected = valid ? choice?.name : requested

    if (
      campus &&
      (selected === 'find_campus' || selected === 'get_campus_details')
    )
      return campusAnswer({ ...campus, name: selected }, language)
    if (task && selected === task.name) {
      const client = createClient<Database>(url.href, publishableKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
        accessToken: async () => token,
        db: { retry: false },
      })
      const now = new Date()
      try {
        return taskAnswer(
          await readTasks(client, owner, task, now, signal, scope),
          task,
          now,
          scope,
          language,
        )
      } catch {
        signal.throwIfAborted()
        return {
          text: (language === 'en' ? "I couldn’t load your tasks. Try again later or open Tasks." : 'Не удалось загрузить задачи. Попробуй чуть позже или открой раздел «Задачи».'),
        }
      }
    }
    return undefined
  }
}

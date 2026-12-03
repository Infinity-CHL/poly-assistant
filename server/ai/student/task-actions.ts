import { readTaskTitle } from '../../../src/shared/lib/task-values.ts'
import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../../../src/shared/api/database.types.ts'
import type { AssistantMetadata } from '../../../src/shared/lib/assistant-response.ts'
import {
  addCalendarDays,
  isoWeekday,
  moscowInstant,
} from '../../../src/shared/lib/moscow-date.ts'
import {
  taskActionKinds,
  type TaskAction,
  type TaskActionKind,
  type TaskActionValues,
} from '../../../src/shared/lib/task-action.ts'
import { moscowDate, scheduleIntent } from '../schedule/intent.ts'
import type { PreviousTurn } from '../store.ts'

const queryWords = new Set([
  'мне',
  'мои',
  'мою',
  'моей',
  'по',
  'об',
  'на',
  'из',
  'для',
  'задачу',
  'задаче',
  'задачи',
  'задача',
  'дедлайн',
  'срок',
  'у',
  'для',
  'с',
])
const weekdays = [
  'понедельник',
  'вторник',
  'сред',
  'четверг',
  'пятниц',
  'суббот',
  'воскресенье',
]

function normalize(text: string) {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase('ru')
    .replaceAll('ё', 'е')
    .trim()
}

const relative = /сегодня|послезавтра|завтра/u
const dateWord =
  /(?:^|\s)(?:до|на|к|срок)\s+(?=(?:\d|следующ|(?:понедельник|вторник|сред|четверг|пятниц|суббот|воскресенье|сегодня|завтра|послезавтра)))/u
const unrecognizedDate =
  /(?:\s(?:до|к)\s+(?:конца|начал|сесс|экзам)|(?:срок|дедлайн)(?=$|[^\p{L}])|(?:\s(?:на|к)\s+)(?:выходн|недел|месяц))/u

function dueAt(value: string, now: Date) {
  const text = normalize(value)
  if (/^(?:без срока|без дедлайна|убери срок|убери дедлайн)$/u.test(text))
    return null
  const [clock] = text.match(/\d{1,2}:\d{2}/g) ?? []
  if (!clock && /\sв\s+\d{1,2}(?:\s|$)/u.test(text)) return undefined
  const today = moscowDate(now)
  const weekday = weekdays.findIndex((day) =>
    new RegExp('(?:^|[^\\p{L}])' + day, 'u').test(text),
  )
  let date: string
  if (weekday >= 0) {
    const offset = (weekday + 1 - isoWeekday(today) + 7) % 7
    date = addCalendarDays(
      today,
      offset + (/следующ/u.test(text) || offset === 0 ? 7 : 0),
    )
  } else {
    if (
      !relative.test(text) &&
      !/\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{2}|\d{1,2}\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/u.test(
        text,
      )
    )
      return undefined
    const parsed = scheduleIntent('Расписание ' + text, now)
    if (!parsed || parsed === 'clarify') return undefined
    date = parsed.args.start
  }
  try {
    return moscowInstant(date, clock?.padStart(5, '0') ?? '23:59')
  } catch {
    return undefined
  }
}

type Command = {
  kind: TaskActionKind
  target: string
  patch: Partial<TaskActionValues>
  needsDate?: boolean
  needsPatch?: boolean
}
const stripTask = (value: string) =>
  value
    .trim()
    .replace(/^(?:мне\s+)?(?:новую\s+)?задач[уаи]\s*/iu, '')
    .replace(/^[«"„]+|[»"“]+$/g, '')
    .trim()

export function taskCommand(
  query: string,
  now = new Date(),
): Command | undefined {
  const text = query
    .trim()
    .replace(/^(?:а\s+)?(?:(?:пожалуйста|можешь)\s*,?\s*)+/iu, '')
    .replace(/[!?.]+$/u, '')
  const content = normalize(text)
  if (content.includes('\n')) return undefined
  let match =
    /^(?:добавь|создай|запиши|заведи|внеси|добавить|создать|записать)\s+(.*)$/iu.exec(
      text,
    )
  if (
    match?.[1] &&
    /задач|лабораторн|задани|подготов(?:ку|иться)|дедлайн|курсов/u.test(
      content,
    ) &&
    !/список задач/u.test(content)
  ) {
    const priority =
      /\s+с\s+(высоким|низким|обычным|средним)\s+приоритетом/iu.exec(match[1])
    const body = stripTask(
      priority ? match[1].replace(priority[0], '') : match[1],
    )
    const normalized = normalize(body)
    const marker = dateWord.exec(normalized)
    const bareDate = /(?:^|\s)(?:сегодня|послезавтра|завтра)(?=\s|$)/u.exec(
      normalized,
    )
    const end = marker?.index ?? bareDate?.index
    const title = end === undefined ? body : stripTask(body.slice(0, end))
    const date = end === undefined ? undefined : dueAt(body.slice(end), now)
    return {
      kind: 'create_task',
      target: '',
      patch: {
        title,
        priority:
          normalize(priority?.[1] ?? '') === 'высоким'
            ? 'high'
            : normalize(priority?.[1] ?? '') === 'низким'
              ? 'low'
              : 'normal',
        dueAt: date ?? null,
        status: 'pending',
      },
      needsDate:
        (end !== undefined && date === undefined) ||
        (end === undefined && unrecognizedDate.test(normalized)),
    }
  }
  match =
    /^(?:перенеси|перенести|измени|изменить|сдвинь)\s+(?:дедлайн|срок)\s*(.*?)\s+(?:на|до|к)\s+(.+)$/iu.exec(
      text,
    )
  if (match?.[1] !== undefined && match[2]) {
    const date = dueAt(match[2], now)
    return {
      kind: 'update_task',
      target: match[1],
      patch: { dueAt: date },
      needsDate: date === undefined,
    }
  }
  match = /^(?:перенеси|перенести)\s+(.*?)\s+(?:на|до|к)\s+(.+)$/iu.exec(text)
  if (
    match?.[1] &&
    match[2] &&
    /задач|лабораторн|задани|курсов/u.test(normalize(match[1]))
  ) {
    const date = dueAt(match[2], now)
    return {
      kind: 'update_task',
      target: match[1],
      patch: { dueAt: date },
      needsDate: date === undefined,
    }
  }
  match = /^(?:убери|сними)\s+(?:дедлайн|срок)\s+(.*)$/iu.exec(text)
  if (match?.[1])
    return { kind: 'update_task', target: match[1], patch: { dueAt: null } }
  match =
    /^(?:поставь|задай|установи)\s+(высокий|низкий|обычный|средний)\s+приоритет(?:\s+(.*))?$/iu.exec(
      text,
    )
  if (match?.[1])
    return {
      kind: 'update_task',
      target: match[2] ?? '',
      patch: {
        priority:
          normalize(match[1]) === 'высокий'
            ? 'high'
            : normalize(match[1]) === 'низкий'
              ? 'low'
              : 'normal',
      },
    }
  match = /^(?:переименуй|переименовать)\s+(.+?)\s+(?:в|на)\s+(.+)$/iu.exec(
    text,
  )
  if (
    match?.[1] &&
    match[2] &&
    /задач|лабораторн|задани|курсов|^[«"]/iu.test(match[1])
  )
    return {
      kind: 'update_task',
      target: match[1],
      patch: { title: stripTask(match[2]) },
    }
  match = /^(?:отметь|отметить)\s+(.+?)\s+(?:как\s+)?выполненн\p{L}*$/iu.exec(
    text,
  )
  if (!match) match = /^(?:заверши|закрой|завершить)\s+(.+)$/iu.exec(text)
  if (
    match?.[1] &&
    /задач|лабораторн|задани|курсов|эт[оуй]/u.test(normalize(match[1]))
  )
    return {
      kind: 'complete_task',
      target: match[1],
      patch: { status: 'completed' },
    }
  if (
    /^(?:измени|изменить|отредактируй|обнови)\s+.*(?:задач|лабораторн|задани)/u.test(
      content,
    )
  )
    return { kind: 'update_task', target: '', patch: {}, needsPatch: true }
  match = /^(?:удали|удалить)\s+(.+)$/iu.exec(text)
  if (
    match?.[1] &&
    /задач|лабораторн|задани|курсов|эт[оуй]/u.test(normalize(match[1]))
  )
    return { kind: 'delete_task', target: match[1], patch: {} }
}

export function taskClarification(query: string): true | undefined
export function taskClarification(
  query: string,
  previous: PreviousTurn | undefined,
): Command | undefined
export function taskClarification(
  query: string,
  previous?: PreviousTurn,
): Command | true | undefined {
  if (query.length > 260) return undefined
  const input = query.trim().replace(/[!?.]+$/u, '')
  const named =
    /^(?:(?:название(?: задачи)?|задача|имею в виду)\s*[:–—]\s*(.+)|[«"](.+)[»"])$/iu.exec(
      input,
    )
  const date =
    /^(?:до |на |к |в )?(?:\d|сегодня|завтра|послезавтра|(?:следующ\p{L}+\s+)?(?:понедельник|вторник|сред|четверг|пятниц|суббот|воскресенье)|без срока)/iu.test(
      input,
    )
      ? dueAt(input, new Date())
      : undefined
  if (arguments.length === 1)
    return named || date !== undefined ? true : undefined
  const requested = previous && taskCommand(previous.question)
  if (!requested) return undefined
  const field = previous?.metadata?.context.taskClarification
  if (field === 'date' && date !== undefined)
    return {
      ...requested,
      needsDate: false,
      patch: { ...requested.patch, dueAt: date },
    }
  const title = named?.[1] ?? named?.[2]
  if (!title) return undefined
  if (field === 'title')
    return { ...requested, patch: { ...requested.patch, title } }
  if (field === 'target') return { ...requested, target: title }
}

type Provider = {
  selectFunction(
    model: string,
    tools: { name: string; description: string; parameters: object }[],
    prompt: string,
    signal: AbortSignal,
  ): Promise<{ name: unknown; args: unknown } | undefined>
}
const descriptions: Record<TaskActionKind, string> = {
  create_task: 'Создать личную учебную задачу',
  update_task: 'Изменить название, срок или приоритет личной задачи',
  complete_task: 'Отметить личную задачу выполненной',
  delete_task: 'Удалить личную учебную задачу',
}

function stems(value: string) {
  return (normalize(value).match(/[\p{L}\d]+/gu) ?? [])
    .filter((word) => !queryWords.has(word))
    .map((word) =>
      word.length >= 5
        ? word.replace(
            /(?:нием|нию|ние|ния|нии|иями|ами|ями|ой|ую|ая|ый|ий|ое|ые|ая|ом|ей|ию|ия|ие|ых|[ауыиоеяю])$/u,
            '',
          )
        : word,
    )
}

function pointsToPrevious(target: string) {
  return (
    !stems(target).length ||
    /^(?:эт(?:ой|ой|у|а|о)|е[её]|не[её]|ей)(?:\s+задач\p{L}*)?$/u.test(
      normalize(target),
    )
  )
}

type Snapshot = TaskActionValues & { id: string; updated_at: string }
interface Proposal extends TaskAction {
  taskId?: string
  expectedVersion?: string
}

export function createTaskActionProposer(
  url: URL,
  key: string,
  provider: Provider,
  model: string,
) {
  return async function (
    owner: string,
    token: string,
    command: Command,
    previous: PreviousTurn | undefined,
    signal: AbortSignal,
  ): Promise<{ text: string; metadata?: AssistantMetadata }> {
    if (command.needsPatch)
      return {
        text: 'Что нужно изменить — название, дедлайн или приоритет? Укажи изменение и название задачи в одном сообщении.',
      }
    const title = command.patch.title
    const clarify = (
      text: string,
      taskClarification: NonNullable<
        AssistantMetadata['context']['taskClarification']
      >,
    ) => ({
      text,
      metadata: {
        blocks: [],
        sources: [],
        context: { topic: 'tasks' as const, taskClarification },
      },
    })
    if (command.needsDate)
      return clarify(
        'Уточни дату дедлайна, например «30 ноября» или «в пятницу в 18:00».',
        'date',
      )
    if (title !== undefined && !readTaskTitle(title))
      return clarify(
        'Введи название задачи в кавычках. Оно должно содержать от 1 до 240 символов.',
        'title',
      )
    let target: Snapshot | undefined
    if (command.kind !== 'create_task') {
      const client = createClient<Database>(url.href, key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
        accessToken: async () => token,
        db: { retry: false },
      })
      const previousIds = previous?.metadata?.context.taskIds ?? []
      const byContext = pointsToPrevious(command.target)
      if (byContext && previousIds.length !== 1)
        return clarify('Уточни название задачи в кавычках.', 'target')
      const terms = stems(command.target)
      for (let offset = 0; offset < 1000; offset += 200) {
        const query = client
          .from('tasks')
          .select('id,title,due_at,priority,status,updated_at')
          .eq('owner_id', owner)
          .order('id')
          .abortSignal(signal)
        if (byContext && previousIds[0]) query.eq('id', previousIds[0])
        const { data, error } = await query.range(offset, offset + 199)
        signal.throwIfAborted()
        if (error)
          return { text: 'Не удалось проверить задачи. Попробуй чуть позже.' }
        for (const row of data) {
          const actual = stems(row.title)
          if (!byContext && !terms.every((word) => actual.includes(word)))
            continue
          if (target)
            return clarify(
              'Нашлось несколько задач. Укажи полное название в кавычках или выбери задачу в учебном плане.',
              'target',
            )
          if (
            row.priority !== 'high' &&
            row.priority !== 'low' &&
            row.priority !== 'normal'
          )
            continue
          target = {
            id: row.id,
            updated_at: row.updated_at,
            title: row.title,
            dueAt: row.due_at,
            status: row.status,
            priority: row.priority,
          }
        }
        if (data.length < 200) break
        if (offset === 800)
          return {
            text: 'Уточни задачу в учебном плане. Я не смог однозначно проверить весь список.',
          }
      }
      if (!target)
        return clarify(
          'Не нашёл такую задачу в твоём учебном плане. Уточни название в кавычках.',
          'target',
        )
      if (command.kind === 'complete_task' && target.status === 'completed')
        return { text: 'Задача уже выполнена.' }
    }

    const before = target
      ? {
          title: target.title,
          dueAt: target.dueAt,
          priority: target.priority,
          status: target.status,
        }
      : null
    const after =
      command.kind === 'delete_task'
        ? null
        : {
            ...(before ??
              ({
                title: '',
                dueAt: null,
                priority: 'normal',
                status: 'pending',
              } as const)),
            ...command.patch,
          }
    if (
      before &&
      after &&
      before.title === after.title &&
      before.dueAt === after.dueAt &&
      before.priority === after.priority &&
      before.status === after.status
    )
      return { text: 'У задачи уже указаны эти значения.' }

    // The provider chooses among action names. The server binds the proposal to
    // the parsed request, a fresh authorized snapshot and its own action ID.
    const choice = await provider
      .selectFunction(
        model,
        taskActionKinds.map((name) => ({
          name,
          description: descriptions[name],
          parameters: { type: 'object', properties: {}, required: [] },
        })),
        'Выбери действие: ' +
          descriptions[command.kind] +
          '. Аргументы не нужны.',
        AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
      )
      .catch(() => undefined)
    signal.throwIfAborted()
    if (
      choice &&
      (choice.name !== command.kind ||
        !choice.args ||
        typeof choice.args !== 'object' ||
        Array.isArray(choice.args) ||
        Object.keys(choice.args).length)
    ) {
      return {
        text: 'Не удалось однозначно определить действие. Уточни, что нужно изменить.',
      }
    }
    const taskAction: Proposal = {
      id: randomUUID(),
      kind: command.kind,
      state: 'awaiting_confirmation',
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      before,
      after,
      taskId: target?.id,
      expectedVersion: target?.updated_at,
    }
    return {
      text: 'Проверь данные задачи и подтверди действие в карточке.',
      metadata: {
        blocks: [],
        sources: [],
        context: { topic: 'tasks' },
        taskAction,
      },
    }
  }
}

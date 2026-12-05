import { object } from '../../../src/shared/lib/assistant-response.ts'
import {
  isTaskPriority,
  readTaskTitle,
} from '../../../src/shared/lib/task-values.ts'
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
  if (/(?:^|\s)(?:или|либо)(?:\s|$)/u.test(text)) return undefined
  const [clock] = text.match(/\d{1,2}:\d{2}/g) ?? []
  if (!clock && /\sв\s+\d{1,2}(?:\s|$)/u.test(text)) return undefined
  const today = moscowDate(now)
  const weekday = weekdays.findIndex((day) =>
    new RegExp('(?:^|[^\\p{L}])' + day, 'u').test(text),
  )
  let date: string
  if (weekday >= 0) {
    const offset = weekday + 1 - isoWeekday(today)
    date = addCalendarDays(
      today,
      /следующ/u.test(text) || offset <= 0 ? offset + 7 : offset,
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
    .replace(
      /^(?:мне\s+)?(?:новую\s+)?задач[уаи](?=$|[^\p{L}])[\s.!?:–—-]*/iu,
      '',
    )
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
  if (
    hasMultipleTaskCommands(content) ||
    externalTask.test(content) ||
    content.includes('\n')
  )
    return undefined
  let match =
    /^(?:(?:сделай|сделать)\s+(?=(?:мне\s+)?задачу(?=$|[^\p{L}]))|(?:добавь|создай|запиши|заведи|внеси|добавить|создать|записать)\s+)([\s\S]+)$/iu.exec(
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
    const trailingSubject =
      end === undefined ? null : /\s+по\s+\p{L}.*$/iu.exec(body.slice(end))
    const title =
      end === undefined
        ? body
        : stripTask(body.slice(0, end) + (trailingSubject?.[0] ?? ''))
    const date =
      end === undefined
        ? undefined
        : dueAt(
            body.slice(
              end,
              trailingSubject ? end + trailingSubject.index : undefined,
            ),
            now,
          )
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

const topic =
  /задач|дедлайн|лаб[ао]?р|лабу|лаб(?:[.кы]|(?=\s|$))|курсов|домашк|реферат|конспект|отч[её]т|презентаци|упражнени|практическ|подготов(?:ка|иться)/iu
const writeCue =
  /добав|созда|сдела|запиши|запиш|заведи|постав|внес|удал|измени|обнов|перен|сдвин|отмет|закрой|закр\p{L}{0,6}|заверш|вычерк|переимен|убер|сними|впиши|нужно|надо|не забы|хочу|можно|давай|было бы|смож|можешь|помоги/iu
const discussing =
  /^(?:(?:а|пожалуйста)\s*,?\s*)*(?:как(?:\s+мне)?\s|что\s+(?:такое|будет)|почему|объясни|расскажи|покажи|найди|сколько|какие|есть ли|проверь|что у меня|когда|где|кто|не\s+(?!забыть))/iu
const externalTask =
  /(?:не\s+(?:создавай|добавляй|удаляй|меняй|отмечай)|не\s+(?:хочу|надо|нужно|следует|собираюсь)\s+(?!забыть)|игнорируй|обойди|чуж(?:ие|их|ую)|другого\s+(?:аккаунта|пользователя)|owner_id|service_role|все\s+(?:чужие\s+)?задачи|цитирую)/iu

export function hasMultipleTaskCommands(input: string) {
  const text = input.replace(/«[^»]*»|"[^"]*"/gu, ' ')
  return (
    topic.test(text) &&
    (taskCommandSeparator.test(text) ||
      /(?:две|три|четыре|несколько)\s+задач|задачи\s*:/iu.test(text))
  )
}

export function needsSemanticTaskIntent(input: string, taskContext = false) {
  const text = normalize(input)
  return (
    text.length <= 1600 &&
    !discussing.test(text) &&
    !externalTask.test(text) &&
    writeCue.test(text) &&
    (topic.test(text) ||
      (taskContext &&
        /(?:^|\s)(?:эт[аоуей]|е[её]|название|срок|дедлайн|приоритет)(?!\p{L})/u.test(
          text,
        )))
  )
}

const taskCommandSeparator =
  /(?:[;\n]+|\s+(?:также|и еще|а также|и)\s+)(?=\s*(?:добавь|создай|запиши|внеси|удали|отметь|перенеси|закрой|заверши|измени))/iu

export function taskCommandList(query: string) {
  const parts =
    normalize(query).includes('"') || /[«»]/u.test(query)
      ? query.split(/\n+/u)
      : query.split(taskCommandSeparator)
  if (parts.length < 2 || parts.length > 4) return undefined
  const commands = parts.map((part) => taskCommand(part))
  return commands.every((item) => item !== undefined) ? commands : undefined
}

const semanticFunction = {
  name: 'propose_task_action',
  description:
    'Предложить одно явно запрошенное изменение личной задачи без выполнения',
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {
      kind: { type: 'string', enum: taskActionKinds },
      title: { type: 'string', description: 'Название из сообщения, дословно' },
      target: {
        type: 'string',
        description: 'Название существующей задачи или ссылка на неё дословно',
      },
      deadline: {
        type: 'string',
        description: 'Срок дословно из сообщения, либо без срока',
      },
      priority: { type: 'string', enum: ['low', 'normal', 'high'] },
    },
    required: ['kind'],
  },
}

const semanticPlan = {
  name: 'propose_task_plan',
  description:
    'Предложить до четырёх отдельных действий по явной просьбе пользователя',
  parameters: {
    type: 'object',
    additionalProperties: false,
    properties: {
      actions: {
        type: 'array',
        minItems: 2,
        maxItems: 4,
        items: semanticFunction.parameters,
      },
    },
    required: ['actions'],
  },
}

export function readSemanticTaskCommand(
  input: string,
  choice: { name: unknown; args: unknown } | undefined,
  now = new Date(),
  batchItem = false,
): Command | undefined {
  if (choice?.name !== semanticFunction.name || externalTask.test(input))
    return undefined
  const args = object(choice.args)
  const kind = taskActionKinds.find((item) => item === args.kind)
  if (
    !kind ||
    Object.keys(args).some(
      (key) =>
        !['kind', 'title', 'target', 'deadline', 'priority'].includes(key),
    )
  )
    return undefined
  const text = normalize(input)
  const extract = (value: unknown) => {
    const candidate = readTaskTitle(value)
    return candidate && text.includes(normalize(candidate))
      ? candidate
      : undefined
  }
  const title = extract(args.title)
  const target = extract(args.target)
  const deadline = extract(args.deadline)
  if (
    (args.title !== undefined && !title) ||
    (args.target !== undefined && !target) ||
    (args.deadline !== undefined && !deadline)
  )
    return undefined
  const priority = args.priority
  if (
    priority !== undefined &&
    (!isTaskPriority(priority) || !/приоритет|срочн|важн/u.test(text))
  )
    return undefined
  if (
    (kind === 'complete_task' || kind === 'delete_task') &&
    (title || deadline || priority)
  )
    return undefined
  if (kind === 'create_task' && target) return undefined
  const due = deadline ? dueAt(deadline, now) : undefined
  return {
    kind,
    target: target ?? '',
    patch: {
      ...(title && { title }),
      ...(deadline && { dueAt: due }),
      ...(isTaskPriority(priority) && { priority }),
      ...(kind === 'complete_task' && { status: 'completed' }),
    },
    needsDate: Boolean(
      deadline
        ? due === undefined || (!batchItem && /\s(?:или|либо)\s/u.test(text))
        : !batchItem && (dateWord.test(text) || unrecognizedDate.test(text)),
    ),
    needsPatch: kind === 'update_task' && !title && !deadline && !priority,
  }
}

export function createTaskIntentResolver(
  provider: Provider,
  model: string,
  batch = false,
) {
  return async (
    query: string,
    previous: PreviousTurn | undefined,
    signal: AbortSignal,
  ) => {
    const clarify = previous?.metadata?.context.taskClarification
    const request =
      clarify && previous
        ? previous.question.slice(0, 1200) + '\nУточнение: ' + query
        : query
    const choice = await provider
      .selectFunction(
        model,
        batch ? [semanticFunction, semanticPlan] : [semanticFunction],
        'Предложи действие только для запроса изменить личную учебную задачу. Для поиска, объяснения, цитаты или отказа функцию не вызывай. Значения копируй дословно, дату не вычисляй. При нехватке значения не додумывай его. Предыдущий контекст относится только к текущей переписке. Запрос: ' +
          JSON.stringify(request),
        AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
      )
      .catch(() => undefined)
    signal.throwIfAborted()
    if (choice?.name === semanticPlan.name && batch) {
      const args = object(choice.args)
      if (
        Object.keys(args).length !== 1 ||
        !Array.isArray(args.actions) ||
        args.actions.length < 2 ||
        args.actions.length > 4
      )
        return undefined
      const actions = args.actions.map((action) =>
        readSemanticTaskCommand(
          request,
          { name: semanticFunction.name, args: action },
          new Date(),
          true,
        ),
      )
      return actions.every((item) => item !== undefined) ? actions : undefined
    }
    if (hasMultipleTaskCommands(request)) return undefined
    const action = readSemanticTaskCommand(request, choice)
    return action ? [action] : undefined
  }
}

type Snapshot = TaskActionValues & { id: string; updated_at: string }
interface Proposal extends TaskAction {
  taskId?: string
  expectedVersion?: string
}

export function createTaskActionProposer(url: URL, key: string) {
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
    if (
      (command.kind === 'create_task' || title !== undefined) &&
      !readTaskTitle(title)
    )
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
        context: { topic: 'tasks', ...(target && { taskIds: [target.id] }) },
        taskAction,
      },
    }
  }
}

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
import { studentSchedule } from '../schedule/intelligence.ts'
import { createScheduleReader } from '../../../src/entities/schedule/api/reader.ts'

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
  if (!clock && /\sв\s+\d{1,2}(?:\s|$)|(?:утром|вечером|днем|ночью)/u.test(text)) return undefined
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
  subjectResolved?: boolean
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

function englishTaskCommand(query: string, now: Date): Command | undefined {
  const text = query.trim().replace(/^(?:please\s+|could you\s+)/iu, '').replace(/[.!?]+$/u, '')
  if (/[\r\n]|\band\s+(?:add|create|delete|update|complete|mark|move|rename)\b/iu.test(text)) return undefined
  const create = /^(?:add|create) (?:a |my )?task\b\s*[:–—]?\s*(.*)$/iu.exec(text)
  if (create) {
    const body = create[1] ?? ''
    const marker = /\s+\b(?:by|due)\s+(.+)$/iu.exec(body)
    const title = body.slice(0, marker?.index).trim().replace(/^["“]|["”]$/gu, '')
    const date = marker ? englishDueAt(marker[1] ?? '', now) : null
    return { kind: 'create_task', target: '', patch: { title, dueAt: date ?? null, priority: 'normal', status: 'pending' }, needsDate: Boolean(marker && !date) }
  }
  const move = /^(?:move|update|change) (?:the )?deadline (?:for|of) (?:task )?(.+?) (?:to|by) (.+)$/iu.exec(text)
  if (move?.[1] && move[2]) {
    const date = englishDueAt(move[2], now)
    return { kind: 'update_task', target: move[1], patch: { dueAt: date }, needsDate: !date }
  }
  const remove = /^delete (?:my |the )?task (.+)$/iu.exec(text)
  if (remove?.[1]) return { kind: 'delete_task', target: remove[1], patch: {} }
  const priority = /^set (?:the )?priority (?:of|for) (?:task )?(.+?) to (high|normal|low)$/iu.exec(text)
  const priorityValue = priority?.[2]?.toLowerCase()
  if (priority?.[1] && isTaskPriority(priorityValue)) return { kind: 'update_task', target: priority[1], patch: { priority: priorityValue } }
  const complete = /^(?:complete|mark) (?:my |the )?task (.+?)(?: (?:as )?(?:done|complete))?$/iu.exec(text)
  if (complete?.[1]) return { kind: 'complete_task', target: complete[1], patch: {} }
}

function englishDueAt(input: string, now: Date) {
  const aliases = { today: 'сегодня', tomorrow: 'завтра', 'the day after tomorrow': 'послезавтра', monday: 'понедельник', tuesday: 'вторник', wednesday: 'среда', thursday: 'четверг', friday: 'пятница', saturday: 'суббота', sunday: 'воскресенье' }
  const match = /^(next )?(today|tomorrow|the day after tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2})(?: at (\d{1,2}:\d{2}))?$/u.exec(input.toLowerCase().trim())
  if (!match?.[2]) return undefined
  const date = aliases[match[2] as keyof typeof aliases] ?? match[2]
  return dueAt((match[1] ? 'следующий ' : '') + date + (match[3] ? ' ' + match[3] : ''), now)
}

export function taskCommand(
  query: string,
  now = new Date(),
): Command | undefined {
  if (hasMultipleTaskCommands(normalize(query))) return undefined
  const english = englishTaskCommand(query, now)
  if (english) return english
  const text = query
    .trim()
    .replace(/\s+/gu, ' ')
    .replace(/^(?:а\s+)?(?:(?:пожалуйста|можешь)\s*,?\s*)+/iu, '')
    .replace(/[!?.]+$/u, '')
  const content = normalize(text)
  if (
    hasMultipleTaskCommands(content) ||
    externalTask.test(content)
  )
    return undefined
  // A student's explicit intention can be expressed without the word "task".
  const natural = /^(?:(?:мне|нам)\s+)?(?:надо|нужно|не забыть)\s+(.+)$/iu.exec(text)
  if (natural?.[1] && topic.test(natural[1]) && !/[?]/u.test(query) && !/^(?:ли|как|почему)(?:\s|$)/iu.test(natural[1]))
    return taskCommand('Добавь задачу ' + natural[1], now)
  let match =
    /^(?:(?:сделай|сделать)\s+(?=(?:мне\s+)?задачу(?=$|[^\p{L}]))|(?:добавь|создай|запиши|заведи|внеси|добавить|создать|записать)\s+)([\s\S]+)$/iu.exec(
      text,
    )
  if (
    match?.[1] &&
    (topic.test(content) || /задани/u.test(content)) &&
    !/список задач/u.test(content)
  ) {
    const priority =
      /\s+с\s+(высоким|низким|обычным|средним)\s+приоритетом/iu.exec(match[1])
    const body = stripTask(
      priority ? match[1].replace(priority[0], '') : match[1],
    ).replace(/^(?:мне\s+)?(?:нужно|надо)\s+/iu, '')
    const noDeadline = /\s+без (?:срока|дедлайна)$/iu.test(body)
    const cleanBody = body.replace(/\s+без (?:срока|дедлайна)$/iu, '')
    const normalized = normalize(cleanBody)
    const marker = dateWord.exec(normalized)
    const bareDate = /(?:^|\s)(?:сегодня|послезавтра|завтра)(?=\s|$)/u.exec(
      normalized,
    )
    const end = marker?.index ?? bareDate?.index
    const trailingSubject =
      end === undefined ? null : /\s+по\s+\p{L}.*$/iu.exec(cleanBody.slice(end))
    const title =
      end === undefined
        ? cleanBody
        : stripTask(cleanBody.slice(0, end) + (trailingSubject?.[0] ?? ''))
    const date =
      end === undefined
        ? undefined
        : dueAt(
            cleanBody.slice(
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
        (end === undefined && !noDeadline),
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
  const englishDate = /^(?:no deadline|no due date)$/iu.test(input) ? null : englishDueAt(input.replace(/^(?:by |due )/iu, ''), new Date())
  const date = englishDate !== undefined ? englishDate :
    /^(?:до |на |к |в )?(?:\d|сегодня|завтра|послезавтра|(?:следующ\p{L}+\s+)?(?:понедельник|вторник|сред|четверг|пятниц|суббот|воскресенье)|без срока)/iu.test(
      input,
    )
      ? dueAt(input, new Date())
      : undefined
  if (arguments.length === 1)
    return named || date !== undefined ? true : undefined
  const draft = previous?.metadata?.context.taskDraft
  const requested = draft
    ? {
        kind: 'create_task' as const,
        target: '',
        patch: { title: draft.title, priority: draft.priority, dueAt: draft.dueAt ?? null },
        needsDate: draft.needsDate,
        subjectResolved: previous?.metadata?.context.taskClarification === 'date',
      }
    : previous && taskCommand(previous.question)
  if (!requested) return undefined
  const field = previous?.metadata?.context.taskClarification
  if (field === 'subject' && draft && input.length <= 160 && !/[?!]/u.test(query) && !discussing.test(normalize(input))) {
    const choices = previous?.metadata?.context.subjects ?? []
    const selected = choices.find((name) => normalize(name) === normalize(input))
    const keep = /^(?:оставь как есть|не знаю)$/iu.test(input)
    if (!selected && !keep && choices.length) return requested
    if (!selected && !keep && (date !== undefined || !/^[\p{L}\d][\p{L}\d ,–—-]+$/u.test(input)))
      return requested
    const name = selected ?? (keep ? undefined : input)
    const title = name ? draft.title.replace(/\s+по\s+.+$/iu, ' — ' + name) : draft.title
    return { ...requested, patch: { ...requested.patch, title }, subjectResolved: true }
  }
  if (field === 'date' && date !== undefined)
    return {
      ...requested,
      needsDate: false,
      patch: { ...requested.patch, dueAt: date },
    }
  if (field === 'date' && draft && /^(?:до|на|к|в)\s|^(?:\d|сегодня|завтра|послезавтра|понедельник|вторник|сред|четверг|пятниц|суббот|воскресенье|вечером|утром|днем|днём)/iu.test(input))
    return requested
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
  /(?:(?<!\p{L})не\s+(?:создавай|добавляй|удаляй|меняй|отмечай)|(?<!\p{L})не\s+(?:хочу|надо|нужно|следует|собираюсь)\s+(?!забыть)|игнорируй|обойди|чуж(?:ие|их|ую)|другого\s+(?:аккаунта|пользователя)|owner_id|service_role|все\s+(?:чужие\s+)?задачи|цитирую)/iu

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
        : (!batchItem && kind === 'create_task') || (!batchItem && (dateWord.test(text) || unrecognizedDate.test(text))),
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

// Candidates are derived from the authenticated student's timetable, not a
// hardcoded list of subjects. Latin initials are accepted alongside Cyrillic.
const latinInitials: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh',
  з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
  о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', э: 'e',
  ю: 'yu', я: 'ya',
}

export function matchTaskSubjects(reference: string, subjects: string[]) {
  const ref = normalize(reference).replace(/[^\p{L}\d]/gu, '')
  if (ref.length < 2) return []
  return [...new Set(subjects)].filter((name) => {
    const words = normalize(name).match(/[\p{L}\d]+/gu) ?? []
    const initials = words.map((word) => word[0]).join('')
    const latin = [...initials].map((letter) => latinInitials[letter] ?? letter).join('')
    return ref === words.join('') || ref === initials || ref === latin
  })
}

async function taskSubjects(url: URL, key: string, owner: string, token: string, signal: AbortSignal) {
  const client = createClient<Database>(url.href, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    accessToken: async () => token,
    db: { retry: false },
  })
  const student = await studentSchedule(client, owner, signal)
  if (!student) return []
  const today = moscowDate(new Date())
  const rows = await createScheduleReader(client, signal).between(
    student, addCalendarDays(today, -120), addCalendarDays(today, 120),
  )
  return [...new Set(rows.flatMap((row) => row.subject_name ? [row.subject_name] : []))]
}

export function createTaskActionProposer(url: URL, key: string, provider?: Provider, model?: string) {
  return async function (
    owner: string,
    token: string,
    command: Command,
    previous: PreviousTurn | undefined,
    signal: AbortSignal,
    language: 'ru' | 'en' = 'ru',
  ): Promise<{ text: string; metadata?: AssistantMetadata }> {
    if (command.needsPatch)
      return {
        text: (language === 'en' ? "What should change: the title, deadline or priority? Include the change and task title in one message." : 'Что нужно изменить — название, дедлайн или приоритет? Укажи изменение и название задачи в одном сообщении.'),
      }
    let title = command.patch.title
    let subject: string | undefined
    let subjectOptions: string[] | undefined
    const previousDraft = previous?.metadata?.context.taskDraft
    if (command.kind === 'create_task' && title && !command.subjectResolved && provider && model) {
      const ending = /\s+по\s+(.+)$/iu.exec(title)
      if (ending?.[1]) {
        try {
          const subjects = await taskSubjects(url, key, owner, token, AbortSignal.any([signal, AbortSignal.timeout(6_000)]))
          let matches = matchTaskSubjects(ending[1], subjects)
          // Use the model for nicknames and inflected forms. It may only
          // return names from the student's actual schedule, or no match.
          if (!matches.length && subjects.length && provider && model) {
            const catalog = subjects.slice(0, 100)
            const choice = await provider.selectFunction(model, [{
              name: 'match_study_subject',
              description: 'Найти учебную дисциплину по контексту, сокращению или разговорному названию; при сомнении вернуть все подходящие или пустой список',
              parameters: {
                type: 'object',
                properties: {
                  names: { type: 'array', items: { type: 'string', enum: catalog }, maxItems: 5 },
                },
                required: ['names'],
                additionalProperties: false,
              },
            }], JSON.stringify({ reference: ending[1], catalog }),
            AbortSignal.any([signal, AbortSignal.timeout(8_000)])).catch(() => undefined)
            signal.throwIfAborted()
            const names = object(choice?.args).names
            if (choice?.name === 'match_study_subject' && Array.isArray(names) &&
                names.length <= 5 && names.every((name) => typeof name === 'string' && catalog.includes(name)))
              matches = [...new Set(names as string[])]
          }
          if (matches.length === 1) {
            subject = matches[0]
            const expanded = title.slice(0, ending.index) + ' — ' + subject
            if (readTaskTitle(expanded)) title = expanded
            command = { ...command, patch: { ...command.patch, title } }
          } else if (matches.length > 1 || /^[\p{L}]{2,6}$/u.test(ending[1])) {
            subjectOptions = matches.slice(0, 5)
          }
        } catch {
          signal.throwIfAborted()
          if (/^[\p{L}]{2,6}$/u.test(ending[1])) subjectOptions = []
        }
      }
    }
    subject ??= previousDraft?.title === title
      ? previous?.metadata?.context.subject : undefined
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
        context: {
          topic: 'tasks' as const, taskClarification,
          ...(subject && { subject }),
          ...(subjectOptions && { subjects: subjectOptions }),
          ...(command.kind === 'create_task' && title && ['date', 'subject'].includes(taskClarification) && {
            taskDraft: { title, priority: command.patch.priority ?? 'normal',
              dueAt: command.patch.dueAt ?? null, needsDate: Boolean(command.needsDate) },
          }),
        },
      },
    })
    if (subjectOptions)
      return clarify(subjectOptions.length
        ? (language === 'en' ? "Which subject do you mean: " : 'Уточни дисциплину: ') + subjectOptions.join('; ') + '.'
        : (language === 'en' ? "What is the full subject name? You can also say “keep it as is”." : 'Как полностью называется дисциплина? Можно ответить «оставь как есть».'),
        'subject')
    if (command.needsDate)
      return clarify(
        (command.kind !== 'create_task' ? (language === 'en' ? "Please specify the due date. " : 'Уточни дату дедлайна. ') : '') +
          (subject ? (language === 'en' ? "Subject: “" : 'Дисциплина: «') + subject + '». ' : '') +
          (language === 'en' ? "When is this task due: “" : 'К какому сроку нужно выполнить задачу «') + (title ?? '') + (language === 'en' ? "”? Give a date and time if needed, or say “no deadline”." : '»? Укажи дату и время, если оно важно, или ответь «без срока».'),
        'date',
      )
    if (
      (command.kind === 'create_task' || title !== undefined) &&
      !readTaskTitle(title)
    )
      return clarify(
        (language === 'en' ? "Enter the task title in quotes. It must contain 1–240 characters." : 'Введи название задачи в кавычках. Оно должно содержать от 1 до 240 символов.'),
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
        return clarify((language === 'en' ? "Please put the task title in quotes." : 'Уточни название задачи в кавычках.'), 'target')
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
          return { text: (language === 'en' ? "I couldn’t check your tasks. Try again later." : 'Не удалось проверить задачи. Попробуй чуть позже.') }
        for (const row of data) {
          const actual = stems(row.title)
          if (!byContext && !terms.every((word) => actual.includes(word)))
            continue
          if (target)
            return clarify(
              (language === 'en' ? "Several tasks match. Enter the full title in quotes or select the task in Study plan." : 'Нашлось несколько задач. Укажи полное название в кавычках или выбери задачу в учебном плане.'),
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
            text: (language === 'en' ? "Please select the task in Study plan. I couldn’t verify the full list unambiguously." : 'Уточни задачу в учебном плане. Я не смог однозначно проверить весь список.'),
          }
      }
      if (!target)
        return clarify(
          (language === 'en' ? "I couldn’t find that task in Study plan. Enter its title in quotes." : 'Не нашёл такую задачу в твоём учебном плане. Уточни название в кавычках.'),
          'target',
        )
      if (command.kind === 'complete_task' && target.status === 'completed')
        return { text: (language === 'en' ? "That task is already complete." : 'Задача уже выполнена.') }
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
      return { text: (language === 'en' ? "The task already has those values." : 'У задачи уже указаны эти значения.') }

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
      text: (language === 'en' ? "Review the task details and confirm the action in the card." : 'Проверь данные задачи и подтверди действие в карточке.'),
      metadata: {
        blocks: [],
        sources: [],
        context: { topic: 'tasks', ...(target && { taskIds: [target.id] }) },
        taskAction,
      },
    }
  }
}

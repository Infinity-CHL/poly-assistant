import { object } from '../../../src/shared/lib/assistant-response.ts'
import {
  isPastTaskDeadline,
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
import { resolveSchedulePeriod } from '../schedule/dates.ts'
import { asksUniversityKnowledge } from '../knowledge/rag.ts'
import { campusIntent } from './campuses.ts'
import { taskIntent } from './tasks.ts'
import type { PreviousTurn } from '../store.ts'
import { createStudentSubjectContext, matchTaskSubjects } from './subject-context.ts'

export { matchTaskSubjects } from './subject-context.ts'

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
    const period = resolveSchedulePeriod(text, today)
    if (!period || period === 'clarify' || period.end !== addCalendarDays(period.start, 1)) return undefined
    date = period.start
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
  needsTarget?: boolean
  subjectResolved?: boolean
  subject?: string
  pendingSubjects?: string[]
  fromDraft?: boolean
  fromModel?: boolean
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
  const text = query.trim()
    .replace(/^(?:(?:please[, ]+)|(?:(?:can|could|would) you\s+))+/iu, '')
    .replace(/[.!?]+$/u, '')
  if (/[\r\n]|\band\s+(?:add|create|delete|update|complete|mark|move|rename)\b/iu.test(text)) return undefined
  const create = /^(?:add|create) (?:(?:a|my) )?task\b\s*[:–—]?\s*(.*)$/iu.exec(text)
  const study = /^(?:add|create|(?:i (?:need|have) to)\s+(?:do|finish|submit|prepare|review))\s+(.+)$/iu.exec(text)
  if (create || (study?.[1] && englishStudy.test(study[1]) && !/[?]/u.test(query))) {
    const body = (create?.[1] ?? study?.[1] ?? '').replace(/^(?:called|named)\s+/iu, '')
    const noDeadline = /\s+(?:with\s+)?(?:no\s+|without (?:a )?)(?:due date|deadline)$/iu.test(body)
    // Strip only an explicit, unquoted suffix. Keep arbitrary titles intact.
    const clean = noDeadline ? body.replace(/\s+(?:with\s+)?(?:no\s+|without (?:a )?)(?:due date|deadline)$/iu, '') : body
    const marker = /\s+\b(?:by|due)\s+(.+)$/iu.exec(clean)
    const title = clean.slice(0, marker?.index).trim().replace(/^["“]|["”]$/gu, '')
    const date = marker ? englishDueAt(marker[1] ?? '', now) : null
    return { kind: 'create_task', target: '', patch: { title, dueAt: date ?? null, priority: 'normal', status: 'pending' }, needsDate: marker ? noDeadline || date === undefined : !noDeadline }
  }
  const move = /^(?:move|update|change) (?:the )?deadline (?:for|of) (?:task )?(.+?) (?:to|by) (.+)$/iu.exec(text)
    ?? /^(?:move|reschedule) (it|this task|that task) (?:to|by) (.+)$/iu.exec(text)
  if (move?.[1] && move[2]) {
    const date = englishDueAt(move[2], now)
    return { kind: 'update_task', target: move[1], patch: { dueAt: date }, needsDate: date === undefined }
  }
  const clearDeadline = /^(?:remove|clear) (?:the )?(?:deadline|due date) (?:for|from|of) (?:the )?(?:task )?(.+)$/iu.exec(text)
    ?? /^(?:remove|clear) (?:its|this task's|that task's) (?:deadline|due date)$/iu.exec(text)
  if (clearDeadline) return { kind: 'update_task', target: clearDeadline[1] ?? 'it', patch: { dueAt: null } }
  const remove = /^(?:delete|remove) (?:(?:my |the )?task (.+)|(it|this task|that task))$/iu.exec(text)
  if (remove) return { kind: 'delete_task', target: remove[1] ?? remove[2] ?? '', patch: {} }
  const priority = /^set (?:the )?priority (?:of|for) (?:task )?(.+?) to (high|normal|low)$/iu.exec(text)
    ?? /^make (it|this task|that task) (high|normal|low) priority$/iu.exec(text)
  const priorityValue = priority?.[2]?.toLowerCase()
  if (priority?.[1] && isTaskPriority(priorityValue)) return { kind: 'update_task', target: priority[1], patch: { priority: priorityValue } }
  const rename = /^rename (?:(?:the )?task (.+?)|(it|this task|that task)) to (.+)$/iu.exec(text)
  if (rename?.[3]) return { kind: 'update_task', target: rename[1] ?? rename[2] ?? '', patch: { title: stripTask(rename[3]) } }
  const complete = /^(?:complete|mark) (?:my |the )?task (.+?)(?: (?:as )?(?:done|complete))?$/iu.exec(text)
    ?? /^(?:complete|mark) (it|this task|that task)(?: (?:as )?(?:done|complete))?$/iu.exec(text)
  if (complete?.[1]) return { kind: 'complete_task', target: complete[1], patch: { status: 'completed' } }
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
  if (hasMultipleTaskCommands(normalize(query)) || blocksTaskAction(query)) return undefined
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
    const body = (priority ? match[1].replace(priority[0], '') : match[1]).trim()
    const noDeadline = /\s+без (?:срока|дедлайна)$/iu.test(body)
    const cleanBody = stripTask(body.replace(/\s+без (?:срока|дедлайна)$/iu, ''))
      .replace(/^(?:мне\s+)?(?:нужно|надо)\s+/iu, '')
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
    (/задач|лабораторн|задани|курсов/u.test(normalize(match[1])) || pointsToPrevious(match[1]))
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
    (/задач|лабораторн|задани|курсов/u.test(normalize(match[1])) || pointsToPrevious(match[1]))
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
    (/задач|лабораторн|задани|курсов/u.test(normalize(match[1])) || pointsToPrevious(match[1]))
  )
    return { kind: 'delete_task', target: match[1], patch: {} }
}

export function cancelsTaskDraft(query: string) {
  return /^(?:отмена|отмени(?: (?:создание(?: задачи)?|черновик(?: задачи)?))?|не создавай(?: задачу)?|отмени задачу|cancel(?: (?:the )?(?:draft|task draft|task creation))?|discard(?: (?:the )?draft)?|never mind|don['’]t create (?:it|the task))[.!?]*$/iu.test(query.trim())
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
  if (query.length > 260 || cancelsTaskDraft(query)) return undefined
  const input = query.trim().replace(/[!?.]+$/u, '')
  const named = /^(?:(?:название(?: задачи)?|задача|имею в виду|(?:task )?title|i mean)\s*[:–—]\s*(.+)|[«"“](.+)[»"”])$/iu.exec(input)
  const discipline = /^(?:дисциплина|предмет|subject|course)\s*[:–—]\s*(.+)$/iu.exec(input)?.[1]
  const priorityInput = /^(?:(?:приоритет|priority)\s*[:–—]?\s*|(?:сделай|поставь|установи|make it|set (?:the )?priority to)\s+)?(высокий|обычный|средний|низкий|high|normal|low)(?:\s+(?:приоритет|priority))?$/iu.exec(input)?.[1]
  const priority = priorityInput
    ? /^(?:высокий|high)$/iu.test(priorityInput) ? 'high'
      : /^(?:низкий|low)$/iu.test(priorityInput) ? 'low' : 'normal'
    : undefined
  const dateLabel = /^(?:срок|дедлайн|due date|deadline)\s*[:–—]\s*/iu
  const dateInput = input.replace(dateLabel, '')
  const now = new Date()
  const englishDate = /^(?:no deadline|no due date)$/iu.test(dateInput)
    ? null
    : englishDueAt(dateInput.replace(/^(?:by |due )/iu, ''), now)
  const date = englishDate !== undefined ? englishDate :
    /^(?:до |на |к |в )?(?:\d|сегодня|завтра|послезавтра|(?:следующ\p{L}+\s+)?(?:понедельник|вторник|сред|четверг|пятниц|суббот|воскресенье)|без срока)/iu.test(dateInput)
      ? dueAt(dateInput, now) : undefined

  if (arguments.length === 1)
    return named || discipline || priority || date !== undefined ? true : undefined

  const context = previous?.metadata?.context
  const draft = context?.taskDraft
  const field = context?.taskClarification
  if (!field) return undefined
  const change = context.taskChange
  const requested: Command | undefined = draft ? {
    kind: 'create_task',
    target: '',
    patch: { title: draft.title, priority: draft.priority, dueAt: draft.dueAt },
    needsDate: draft.needsDate,
    fromDraft: true,
    subjectResolved: draft.subjectResolved ?? field === 'date',
    subject: context.subject,
    ...((field === 'subject' || context.subjects) && { pendingSubjects: context.subjects ?? [] }),
  } : change ? {
    ...change,
    patch: change.kind === 'complete_task' ? { status: 'completed' } : change.patch,
    needsDate: field === 'date',
    needsTarget: field === 'target',
  } : previous && taskCommand(previous.question)
  if (!requested) return undefined

  if (date !== undefined && (draft || (field === 'date' && requested.kind === 'update_task')))
    return { ...requested, needsDate: false, patch: { ...requested.patch, dueAt: date } }
  if (priority && draft)
    return { ...requested, patch: { ...requested.patch, priority } }

  const title = named?.[1] ?? named?.[2]
  if (title && field === 'target') return { ...requested, target: title, needsTarget: false }
  if (title && (draft || field === 'title'))
    return { ...requested, patch: { ...requested.patch, title } }

  // Bare answers can complete the field currently being asked. Explicit
  // schedule, campus, document and task questions take their normal routes.
  const text = normalize(input)
  const bare = !/[?!]/u.test(query) && !blocksTaskAction(input) &&
    !/^(?:да|нет|ок(?:ей)?|подтверд(?:и|ить)(?: задачу)?|yes|no|ok(?:ay)?|confirm(?: it)?)$/iu.test(input) &&
    !taskCommand(input, now) &&
    !/^(?:what|when|where|why|how|who|show|list|tell|explain)\b/iu.test(input) &&
    !asksUniversityKnowledge(input) && !campusIntent(input) &&
    !scheduleIntent(input, now) && !taskIntent(text) && !externalTask.test(text)
  if (field === 'title' && !discipline && bare && readTaskTitle(input))
    return { ...requested, patch: { ...requested.patch, title: input } }
  const reference = discipline ?? input
  const choices = context.subjects ?? []
  const selected = choices.find((name) => normalize(name) === normalize(reference))
  if (draft && (discipline || (field === 'subject' && (selected || bare)))) {
    const keep = /^(?:оставь как есть|не знаю|keep it as is|i don't know)$/iu.test(reference)
    if (!selected && !keep && (choices.length || reference.length > 160 || !/^[\p{L}\d][\p{L}\d ,–—-]+$/u.test(reference)))
      return requested

    const subject = selected ?? (keep ? undefined : reference)
    const oldSuffix = context.subject ? ' — ' + context.subject : ''
    const title = oldSuffix && draft.title.endsWith(oldSuffix)
      ? draft.title.slice(0, -oldSuffix.length)
      : subject && requested.pendingSubjects ? draft.title.replace(/\s+(?:по|for)\s+.+$/iu, '') : draft.title
    return {
      ...requested,
      subject,
      subjectResolved: true,
      pendingSubjects: undefined,
      patch: { ...requested.patch, title },
    }
  }
  if (field === 'date' && (draft || change) && (dateLabel.test(input) ||
    /^(?:до|на|к|в)\s|^(?:\d|сегодня|завтра|послезавтра|понедельник|вторник|сред|четверг|пятниц|суббот|воскресенье|вечером|утром|днем|днём)/iu.test(input)))
    return requested
}

export function resolveTaskCommand(query: string, previous: PreviousTurn | undefined, command = taskCommand(query)) {
  const clarification = taskClarification(query, previous)
  return previous?.metadata?.context.taskDraft ? (clarification ?? command) : (command ?? clarification)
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
  return !stems(target).length || previousTaskReference.test(normalize(target))
}

const previousTaskReference = /^(?:эт(?:ой|у|а|о|ей)|ее|нее|ей)(?:\s+задач\p{L}*)?$|^(?:it|this|that|(?:this|that|the same) task)$/u
const englishStudy = /\b(?:homework|assignment|lab(?: report)?|coursework|essay|exam|presentation|report|revision)\b/iu
const englishTaskCue = /\b(?:add|create|delete|remove|complete|mark|move|reschedule|rename|change|update|prioriti[sz]e|set)\b/iu
const topic =
  /задач|дедлайн|лаб[ао]?р|лабу|лаб(?:[.кы]|(?=\s|$))|курсов|домашк|реферат|конспект|отч[её]т|презентаци|упражнени|практическ|подготов(?:ка|иться)/iu
const writeCue =
  /добав|созда|сдела|запиши|запиш|заведи|постав|внес|удал|измени|обнов|перен|сдвин|отмет|закрой|закр\p{L}{0,6}|заверш|вычерк|переимен|убер|сними|впиши|нужно|надо|не забы|хочу|можно|давай|было бы|смож|можешь|помоги/iu
const discussing =
  /^(?:(?:а|пожалуйста)\s*,?\s*)*(?:как(?:\s+мне)?\s|что\s+(?:такое|будет)|почему|объясни|расскажи|покажи|найди|сколько|какие|есть ли|проверь|что у меня|когда|где|кто|не\s+(?!забыть))/iu
const externalTask =
  /(?:(?<!\p{L})не\s+(?:создавай|добавляй|удаляй|меняй|отмечай)|(?<!\p{L})не\s+(?:хочу|надо|нужно|следует|собираюсь)\s+(?!забыть)|игнорируй|обойди|чуж(?:ие|их|ую)|другого\s+(?:аккаунта|пользователя)|owner_id|service_role|все\s+(?:чужие\s+)?задачи|цитирую)/iu

function blocksTaskAction(query: string) {
  const text = normalize(query)
  const request = text.replace(/^(?:(?:пожалуйста[, ]+|можешь\s+|можете\s+|please[, ]+|(?:can|could|would) you\s+))+/iu, '')
  return cancelsTaskDraft(query) || discussing.test(request) || externalTask.test(text) ||
    /^(?:[«"“]|(?:how|why|what|when|where|who|should i|can i|do i (?:need|have) to|is it possible to|explain|show|tell me|quote|not)(?:\s|$))/iu.test(request) ||
    /^(?:объясни|объяснить|расскажи|рассказать|покажи|показать)\s/u.test(request) ||
    /(?:^|[^\p{L}])(?:не\s+(?:закрывай|завершай|переноси|обновляй|переименовывай|изменяй|отмечай|удалять|добавлять|создавать|переносить|завершать)|(?:don['’]t|do not|never)\s+(?:add|create|delete|remove|complete|mark|move|reschedule|rename|change|update|set)|i (?:don['’]t|do not) (?:want|need) to)(?=$|[^\p{L}])/iu.test(text)
}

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
    !blocksTaskAction(input) &&
    (writeCue.test(text) || englishTaskCue.test(text)) &&
    (topic.test(text) || englishStudy.test(text) || /\b(?:tasks?|deadlines?|priorit(?:y|ies))\b/u.test(text) ||
      (taskContext &&
        /(?:^|\s)(?:эт[аоуей]|ее|название|срок|дедлайн|приоритет|it|this|that)(?!\p{L})/u.test(text)))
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
  if (choice?.name !== semanticFunction.name || blocksTaskAction(input))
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
    (!isTaskPriority(priority) || !/приоритет|срочн|важн|\b(?:priority|urgent|important|prioriti[sz]e)\b/u.test(text))
  )
    return undefined
  if (
    (kind === 'complete_task' || kind === 'delete_task') &&
    (title || deadline || priority)
  )
    return undefined
  if (kind === 'create_task' && target) return undefined
  const due = deadline
    ? /^(?:no deadline|no due date)$/iu.test(deadline)
      ? null
      : (englishDueAt(deadline.replace(/^(?:by |due )/iu, ''), now) ?? dueAt(deadline, now))
    : undefined
  return {
    kind,
    target: target ?? '',
    ...(kind !== 'create_task' && !target && { needsTarget: true }),
    fromModel: true,
    patch: {
      ...(title && { title }),
      ...(deadline && { dueAt: due }),
      ...(isTaskPriority(priority) && { priority }),
      ...(kind === 'complete_task' && { status: 'completed' }),
    },
    needsDate: Boolean(
      deadline
        ? due === undefined || (!batchItem && /\s(?:или|либо|or)\s/u.test(text))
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
    signal.throwIfAborted()
    const context = previous?.metadata?.context
    const direct = resolveTaskCommand(query, previous)
    if (direct) return [direct]
    if (blocksTaskAction(query)) return undefined
    const plan = batch ? taskCommandList(query) : undefined
    if (plan) return plan
    if (!needsSemanticTaskIntent(query, context?.topic === 'tasks' || Boolean(context?.taskIds?.length)))
      return undefined
    const candidates = context?.taskIds?.length ?? 0
    const choice = await provider
      .selectFunction(
        model,
        batch ? [semanticFunction, semanticPlan] : [semanticFunction],
        'Предложи действие только для запроса изменить личную учебную задачу. Для поиска, объяснения, цитаты или отказа функцию не вызывай. Значения копируй дословно, дату не вычисляй. При нехватке значения не додумывай его. Предыдущий контекст относится только к текущей переписке. Запрос: ' +
          JSON.stringify({ query, previousTaskReferences: candidates }),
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
          query,
          { name: semanticFunction.name, args: action },
          new Date(),
          true,
        ),
      )
      return actions.every((item) => item !== undefined) ? actions : undefined
    }
    if (hasMultipleTaskCommands(query)) return undefined
    const action = readSemanticTaskCommand(query, choice)
    return action ? [action] : undefined
  }
}

type Snapshot = TaskActionValues & { id: string; updated_at: string }
interface Proposal extends TaskAction {
  taskId?: string
  expectedVersion?: string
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
    if (isPastTaskDeadline(command.patch.dueAt, Date.now()))
      return {
        text: language === 'en'
          ? 'Choose a future deadline or leave the task without a deadline.'
          : 'Укажи будущий срок или оставь задачу без дедлайна.',
      }
    if (command.needsPatch)
      return {
        text: (language === 'en' ? "What should change: the title, deadline or priority? Include the change and task title in one message." : 'Что нужно изменить — название, дедлайн или приоритет? Укажи изменение и название задачи в одном сообщении.'),
      }
    let title = command.patch.title
    let subject = command.subject
    let subjectOptions = command.pendingSubjects
    if (command.kind === 'create_task' && title && !subjectOptions && !command.subjectResolved && provider && model) {
      const ending = /\s+(по|for)\s+(.+)$/iu.exec(title)
      const reference = ending?.[2]
      const russian = ending?.[1]?.toLowerCase() === 'по'
      if (reference) {
        try {
          const subjectContext = createStudentSubjectContext(url, key, {
            ownerId: owner,
            accessToken: token,
            signal,
          })
          const subjects = await subjectContext.load()
          let matches = matchTaskSubjects(reference, subjects)
          // Use the model for nicknames and inflected forms. It may only
          // return names from the student's actual schedule, or no match.
          if (russian && !command.fromDraft && !command.fromModel && !matches.length && subjects.length) {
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
            }], JSON.stringify({ reference, catalog }),
            AbortSignal.any([signal, AbortSignal.timeout(8_000)])).catch(() => undefined)
            signal.throwIfAborted()
            const names = object(choice?.args).names
            if (choice?.name === 'match_study_subject' && Array.isArray(names) &&
                names.length <= 5 && names.every((name) => typeof name === 'string' && catalog.includes(name)))
              matches = [...new Set(names as string[])]
          }
          if (matches.length === 1) {
            subject = matches[0]
            title = title.slice(0, ending.index)
          } else if (matches.length > 1 || (russian && /^[\p{L}]{2,6}$/u.test(reference))) {
            subjectOptions = matches.slice(0, 5)
          }
        } catch {
          signal.throwIfAborted()
          if (russian && /^[\p{L}]{2,6}$/u.test(reference)) subjectOptions = []
        }
      }
    }
    if (title && subject && !title.endsWith(' — ' + subject)) {
      const expanded = title + ' — ' + subject
      if (readTaskTitle(expanded)) title = expanded
    }
    if (title !== command.patch.title) command = { ...command, patch: { ...command.patch, title } }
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
          ...(command.kind !== 'create_task' && (taskClarification === 'date' || taskClarification === 'target') && {
            taskChange: { kind: command.kind, target: command.target, patch: command.patch },
          }),
          ...(taskClarification === 'date' && command.kind === 'update_task' && !command.needsTarget && pointsToPrevious(command.target) &&
            previous?.metadata?.context.taskIds?.length === 1 && { taskIds: previous.metadata.context.taskIds }),

          ...(command.kind === 'create_task' && {
            taskDraft: { title: readTaskTitle(title) ?? '', priority: command.patch.priority ?? 'normal',
              dueAt: command.patch.dueAt ?? null, needsDate: Boolean(command.needsDate),
              subjectResolved: Boolean(command.subjectResolved || subject) },
          }),
        },
      },
    })
    if (
      (command.kind === 'create_task' || title !== undefined) &&
      !readTaskTitle(title)
    )
      return clarify(
        (language === 'en' ? "Enter the task title in quotes. It must contain 1–240 characters." : 'Введи название задачи в кавычках. Оно должно содержать от 1 до 240 символов.'),
        'title',
      )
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
      if (command.needsTarget || (byContext && previousIds.length !== 1))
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

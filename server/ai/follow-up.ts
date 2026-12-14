import { addCalendarDays, parseCalendarDate } from '../../src/shared/lib/moscow-date.ts'
import { validCalendarDate } from '../../src/shared/lib/data-validation.ts'
import type { AssistantMetadata } from '../../src/shared/lib/assistant-response.ts'
import { normalize } from './knowledge/retrieval.ts'
import { scheduleIntent, type ScheduleIntent } from './schedule/intent.ts'
import { isScheduleDateOnly } from './schedule/dates.ts'
import type { LessonSelection } from './schedule/tools.ts'
import type { PreviousTurn } from './store.ts'
import type { StudentFollowUp } from './student/intelligence.ts'
import type { TaskIntent, TaskScope } from './student/tasks.ts'

export interface DocumentReference {
  id?: string
  title?: string
}

type FollowUp =
  | { kind: 'clarify'; text: string }
  | { kind: 'student'; input: StudentFollowUp }
  | { kind: 'schedule'; intent: ScheduleIntent; selection?: LessonSelection }
  | { kind: 'document'; reference: DocumentReference }

const scheduleTopics = new Set(['schedule', 'lesson', 'free_time'])
const lessonDetails =
  /^(?:(?:во сколько|когда|где)(?:\s+(?:она|оно|это занятие|эта пара|пара))?|кто (?:ее |его )?ведет|какая аудитория)$/u
const bareOrdinal =
  /^(?:во сколько|когда|где)\s+(?:перв|втор|трет|четверт|пят|шест|седьм|восьм|[1-8])[\p{L}\d-]*(?:\s+пара)?$/u
const freeTime =
  /^(?:(?:когда|какое|есть ли).{0,26}(?:свободное время|свободные окна|окн[оа])|свободное время|свободные окна)$/u
const travel =
  /^(?:(?:как|на чем)\s+(?:туда|до него|до нее|до этого корпуса)\s+(?:добраться|доехать|дойти)|как\s+(?:добраться|доехать|дойти)\s+(?:туда|до него|до нее|до этого корпуса)|покажи\s+(?:его\s+)?(?:на карте|адрес)|построй\s+(?:туда\s+)?маршрут|адрес(?:\s+этого корпуса)?|сколько (?:туда )?ехать)$/u
const studyTravel = [
  /^(?:куда(?: (?:сегодня|завтра|послезавтра))? (?:ехать|идти)(?: (?:сегодня|завтра|послезавтра))?(?: на учебу)?|на учебу)$/u,
  /^в каком корпусе (?:у меня )?(?:(?:сегодня|завтра) )?первая пара(?: (?:сегодня|завтра))?$/u,
  /^(?:where (?:should|do) i go(?: (?:today|tomorrow))?(?: for (?:class|classes|university))?(?: (?:today|tomorrow))?|(?:to|for) (?:class|classes|university))$/u,
  /^(?:what|which) (?:building|campus) is (?:my |the )?first (?:class|lesson)(?: in)?(?: (?:today|tomorrow))?$/u,
]
const documentDetails =
  /^(?:(?:а\s+)?(?:можно\s+)?(?:поподробнее|подробнее|по шагам)|расскажи подробнее(?:\s+о (?:ней|нем))?|(?:где|как|когда|за сколько)\s+(?:(?:ее|его|это)\s+)?(?:заказать|получить|оформить|забрать)(?:\s+(?:ее|его|это))?|(?:какие|что)\s+(?:для этого\s+)?(?:нужны|нужно) (?:документы|принести))$/u
const taskObject =
  /^(?:(?:когда|до какого числа|во сколько|до скольких)(?:\s+(?:ее|его))?\s+(?:сдать|закончить|выполнить)|(?:какой|когда)\s+(?:у нее |ее )?срок|(?:какой|что с)\s+(?:ее )?(?:приоритет|статус)|(?:покажи|подробнее про)\s+(?:первую|вторую|третью|эту) задачу)$/u
const ordinal = /\b([1-8])\b|(?:^|\s)(перв|втор|трет)/u
const ambiguous = {
  kind: 'clarify',
  text: 'Уточни, о какой дате, задаче, корпусе или инструкции ты спрашиваешь.',
} as const

function followText(query: string) {
  const text = normalize(query)
    .trim()
    .replace(/[?!.]+$/u, '')
    .replace(/^а\s+/u, '')
    .trim()
  const english = text.replace(/^(?:and |what about )/u, '')
  switch (english) {
    case 'tomorrow': return 'завтра'
    case 'today': return 'сегодня'
    case 'the day after tomorrow': return 'послезавтра'
    case 'what time is the second class':
    case 'what time is the second one': return 'во сколько вторая пара'
    case 'how can i get there':
    case 'how do i get there': return 'как туда добраться'
    case 'tell me more': return 'подробнее'
    case 'how do i get it': return 'как ее получить'
    case 'the urgent ones':
    case 'which ones are urgent': return 'самые срочные'
    case 'what is already overdue':
    case 'which ones are overdue': return 'что уже просрочено'
    case 'the ones without a deadline': return 'без срока'
    case 'what is its deadline':
    case 'when is it due': return 'какой у нее срок'
    case 'when do i have free time': return 'свободное время'
    default: return text
  }
}

export function studyTravelPlan(query: string, context: AssistantMetadata['context'] | undefined, now: Date) {
  const text = followText(query)
  const explicit = studyTravel.some((pattern) => pattern.test(text)) ||
    (scheduleRoomQuestion(text) && Boolean(context?.date))
  const schedule = context?.topic && scheduleTopics.has(context.topic)
  if (!explicit && !(schedule && context?.compound !== 'campus_day' && context?.compound !== 'next_campus' && travel.test(text)))
    return undefined
  const dated = /сегодня|завтра|\b(?:today|tomorrow)\b/u.test(text)
  const first = /первая|\bfirst\b/u.test(text)
  if (dated || (first && !context?.date)) {
    const intent = scheduleIntent('Расписание ' + text, now)
    if (intent && intent !== 'clarify')
      return { args: { start: intent.args.start, end: intent.args.end }, first }
  }
  if (schedule && validCalendarDate(context?.date)) {
    const bounds = period(context.date, context.periodEnd ?? addCalendarDays(context.date, 1))
    if (bounds && parseCalendarDate(bounds.end) - parseCalendarDate(bounds.start) === 86_400_000)
      return { args: bounds, first, ...(context.lesson && !first && travel.test(text) && { lesson: context.lesson }) }
  }
  return { clarify: true } as const
}

const scheduleRoomQuestion = (text: string) => /^(?:где аудитория|в какой аудитории|where is the classroom)$/u.test(text)

function taskFilter(text: string): TaskIntent | undefined {
  if (/^(?:что |какие |какие задачи )?(?:уже )?просрочен[оы]$/u.test(text))
    return { name: 'get_overdue_tasks' }
  if (
    /^(?:(?:что|какие)\s+)?(?:из них\s+)?(?:самые\s+)?срочн(?:ые|о)(?:\s+задачи)?$/u.test(
      text,
    ) ||
    text === 'что нужно сделать в первую очередь'
  )
    return { name: 'get_tasks', filter: 'urgent' }
  if (/^(?:(?:какие|что)\s+)?(?:из них\s+)?без срока$/u.test(text))
    return { name: 'get_tasks', filter: 'undated' }
  if (
    /^(?:(?:какие|что)\s+)?(?:из них\s+)?(?:уже\s+)?выполнен[оы]$/u.test(text)
  )
    return { name: 'get_tasks', filter: 'completed' }
  return undefined
}

export function mayNeedPrevious(query: string) {
  if (query.length > 240) return false
  const text = followText(query)
  return (
    /^а\s/iu.test(query.trim()) ||
    isScheduleDateOnly(text) ||
    freeTime.test(text) ||
    bareOrdinal.test(text) ||
    lessonDetails.test(text) ||
    travel.test(text) ||
    studyTravel.some((pattern) => pattern.test(text)) ||
    documentDetails.test(text) ||
    taskObject.test(text) ||
    Boolean(taskFilter(text))
  )
}

function period(
  date: string | undefined,
  end: string | undefined,
): { start: string; end: string } | undefined {
  if (!date || !end) return undefined
  try {
    const days = (parseCalendarDate(end) - parseCalendarDate(date)) / 86_400_000
    if (days > 0 && days <= 120) return { start: date, end }
  } catch {
    return undefined
  }
}

export function resolveFollowUp(
  query: string,
  previous: PreviousTurn | undefined,
  now: Date,
  language: 'ru' | 'en' = 'ru',
): FollowUp | undefined {
  const text = followText(query)
  const metadata = previous?.metadata
  const context = metadata?.context
  // Older cards can identify a single campus or document even without a stored reference.
  const topic = context?.compound
    ? travel.test(text) &&
      (context.compound === 'next_campus' || context.compound === 'campus_day')
      ? 'campus'
      : documentDetails.test(text) && context.compound === 'document_window'
        ? 'document'
        : (taskObject.test(text) || taskFilter(text)) &&
            (context.compound === 'agenda' ||
              context.compound === 'task_window')
          ? 'tasks'
          : context.topic
    : (context?.topic ?? metadata?.blocks[0]?.type)
  const bounds = period(context?.date, context?.periodEnd)

  if (topic === 'tasks') {
    const task = taskFilter(text)
    if (task) return { kind: 'student', input: { task, scope: bounds } }
    if (taskObject.test(text)) {
      const match = ordinal.exec(text)
      const index = match?.[1]
        ? Number(match[1]) - 1
        : match?.[2]
          ? ['перв', 'втор', 'трет'].indexOf(match[2])
          : undefined
      const ids = context?.taskIds ?? []
      const scope: TaskScope = {
        id:
          index === undefined
            ? ids.length === 1
              ? ids[0]
              : undefined
            : ids[index],
      }
      return scope.id
        ? {
            kind: 'student',
            input: { task: { name: 'get_tasks', filter: 'all' }, scope },
          }
        : { kind: 'clarify', text: (language === 'en' ? "Which task do you mean?" : 'Уточни, о какой задаче идёт речь.') }
    }
  }
  if (topic === 'campus' && travel.test(text)) {
    const blocks =
      metadata?.blocks.filter((block) => block.type === 'campus') ?? []
    const campus =
      context?.campus ?? (blocks.length === 1 ? blocks[0]?.title : undefined)
    if (campus)
      return {
        kind: 'student',
        input: {
          campus: {
            name: 'get_campus_details',
            query: campus,
            all: false,
            travelTime: text.startsWith('сколько'),
          },
        },
      }
    return {
      kind: 'clarify',
      text: (language === 'en' ? "Which building do you need directions to?" : 'Уточни, до какого корпуса построить маршрут.'),
    }
  }
  if (topic === 'document' && documentDetails.test(text)) {
    const blocks =
      metadata?.blocks.filter((block) => block.type === 'document') ?? []
    const id =
      context?.document ??
      (context?.documentIds?.length === 1 ? context.documentIds[0] : undefined)
    const title = blocks.length === 1 ? blocks[0]?.title : undefined
    if (id || title)
      return { kind: 'document', reference: id ? { id } : { title } }
    return {
      kind: 'clarify',
      text: (language === 'en' ? "Which certificate or guide do you want to know more about?" : 'Уточни, о какой справке или инструкции рассказать подробнее.'),
    }
  }
  if (topic && scheduleTopics.has(topic)) {
    if (bounds && freeTime.test(text))
      return {
        kind: 'schedule',
        intent: { name: 'get_free_time', args: bounds },
      }
    // A new date changes the range, while a request for details keeps the selected day or period.
    if (isScheduleDateOnly(text) || bareOrdinal.test(text)) {
      const intent = scheduleIntent(
        isScheduleDateOnly(text) ? 'Расписание ' + text : query,
        now,
        { ...context, topic },
      )
      if (intent) {
        if (
          isScheduleDateOnly(text) &&
          intent !== 'clarify' &&
          (context?.tool === 'get_exam_schedule' || topic === 'free_time')
        ) {
          return {
            kind: 'schedule',
            intent: {
              ...intent,
              name:
                topic === 'free_time' ? 'get_free_time' : 'get_exam_schedule',
            },
          }
        }
        return { kind: 'schedule', intent }
      }
    }
    const querySubject = text.replace(
      /^(?:(?:во сколько|когда|где)\s+|(?:а )?по\s+)/u,
      '',
    )
    const subjects = [
      ...new Set([
        ...(context?.subjects ?? []),
        ...(context?.subject ? [context.subject] : []),
      ]),
    ]
    const subject = subjects.find((name) => normalize(name) === querySubject)
    if (bounds && (subject || lessonDetails.test(text))) {
      const id =
        subject && subject !== context?.subject ? undefined : context?.lesson
      const detail = text.startsWith('кто ')
        ? ('teacher' as const)
        : /^(?:где|какая аудитория)/u.test(text)
          ? ('location' as const)
          : undefined
      const selection = id
        ? { id, ...(detail ? { detail } : {}) }
        : subject
          ? { subject, ...(detail ? { detail } : {}) }
          : undefined
      if (selection)
        return {
          kind: 'schedule',
          intent: {
            name:
              context?.tool === 'get_exam_schedule'
                ? 'get_exam_schedule'
                : 'get_schedule',
            args: bounds,
          },
          selection,
        }
    }
  }
  if (
    isScheduleDateOnly(text) ||
    bareOrdinal.test(text) ||
    lessonDetails.test(text) ||
    documentDetails.test(text) ||
    travel.test(text) ||
    taskObject.test(text) ||
    (taskFilter(text) && text.includes('из них'))
  )
    return language === 'en' ? { kind: 'clarify', text: 'Which date, task, campus or guide do you mean?' } : ambiguous
  return undefined
}

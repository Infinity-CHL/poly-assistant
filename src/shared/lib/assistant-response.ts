import { isInternationalGuideHref } from './international-categories.ts'
import { yandexMapsLink } from './yandex-maps.ts'
import { readTaskAction, type TaskAction, type TaskActionKind, type TaskProposalChanges } from './task-action.ts'
import { validTimestamp } from './data-validation.ts'
import { isTaskPriority, readTaskTitle } from './task-values.ts'
import { isScheduleHref } from './schedule-link.ts'
import { isTaskViewHref } from './task-view-link.ts'

export type BlockKind =
  'schedule' | 'lesson' | 'tasks' | 'document' | 'campus' | 'free_time'

interface BlockRow {
  title: string
  detail?: string
}

interface BlockContent {
  title: string
  summary?: string
  items?: BlockRow[]
  href?: string
  mapHref?: string
  routeHref?: string
}

export type ScheduleBlock = BlockContent & { type: 'schedule' }
export type LessonBlock = BlockContent & { type: 'lesson' }
export type TaskListBlock = BlockContent & { type: 'tasks' }
export type KnowledgeDocumentBlock = BlockContent & { type: 'document' }
export type CampusBlock = BlockContent & { type: 'campus' }
export type FreeTimeBlock = BlockContent & { type: 'free_time' }

export type AssistantBlock =
  | ScheduleBlock
  | LessonBlock
  | TaskListBlock
  | KnowledgeDocumentBlock
  | CampusBlock
  | FreeTimeBlock
export interface AssistantSource {
  title: string
  url: string
  verifiedOn?: string
  description?: string
}
export function taskActionCards(metadata?: AssistantMetadata) {
  return metadata?.taskAction
    ? [metadata.taskAction]
    : (metadata?.taskActions ?? [])
}

export interface AssistantMetadata {
  taskAction?: TaskAction
  taskActions?: TaskAction[]
  blocks: AssistantBlock[]
  sources: AssistantSource[]
  context: {
    date?: string
    periodEnd?: string
    group?: string
    campus?: string
    document?: string
    topic?: BlockKind
    compound?:
      | 'agenda'
      | 'task_window'
      | 'next_campus'
      | 'campus_day'
      | 'document_window'
    tool?: string
    filter?: string
    lesson?: string
    subject?: string
    subjects?: string[]
    taskIds?: string[]
    taskClarification?: 'date' | 'title' | 'target' | 'subject'
    taskDraft?: { title: string; priority: 'low' | 'normal' | 'high'; dueAt: string | null; needsDate: boolean; subjectResolved?: boolean }
    taskChange?: { kind: Exclude<TaskActionKind, 'create_task'>; target: string; patch: Partial<TaskProposalChanges> }
    documentIds?: string[]
  }
}

const kinds: readonly string[] = [
  'schedule',
  'lesson',
  'tasks',
  'document',
  'campus',
  'free_time',
]
const routes = new Set([
  '/schedule',
  '/schedule/semester',
  '/tasks',
  '/navigation',
  '/documents',
  '/profile',
])

export function verifiedHttps(value: string) {
  const url = URL.parse(value)
  return url?.protocol === 'https:' && !url.username && !url.password
    ? url.href
    : undefined
}

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return value as Record<string, unknown>
}

function mapLink(value: unknown, route = false) {
  if (typeof value !== 'string') return undefined
  const safe = verifiedHttps(value)
  if (!safe) return undefined
  const url = new URL(safe)
  let address: string | null = null
  if (url.origin === 'https://yandex.ru' && url.pathname === '/maps/') {
    if (route) {
      const point = url.searchParams.get('rtext')
      if (url.searchParams.get('mode') === 'routes' && point?.startsWith('~'))
        address = point.slice(1)
    } else {
      address = url.searchParams.get('text')
    }
  } else if (
    url.origin === 'https://www.google.com' &&
    url.pathname === (route ? '/maps/dir/' : '/maps/search/')
  ) {
    // Existing chat cards may still contain links persisted by the previous provider.
    address = url.searchParams.get(route ? 'destination' : 'query')
  }
  return address?.trim() && !address.includes('~')
    ? yandexMapsLink(address, route)
    : undefined
}

export function readAssistantMetadata(
  value: unknown,
): AssistantMetadata | undefined {
  const data = object(value)
  if (!Array.isArray(data.blocks) || !Array.isArray(data.sources))
    return undefined
  const blocks: AssistantBlock[] = []
  for (const item of data.blocks.slice(0, 8)) {
    const { type, title, summary, items, href, mapHref, routeHref } =
      object(item)
    if (
      typeof type !== 'string' ||
      !kinds.includes(type) ||
      typeof title !== 'string'
    )
      continue
    blocks.push({
      type: type as BlockKind,
      title: title.slice(0, 240),
      summary: typeof summary === 'string' ? summary.slice(0, 900) : undefined,
      items: Array.isArray(items)
        ? items.slice(0, 20).flatMap((item: unknown) => {
            const { title, detail } = object(item)
            return typeof title === 'string'
              ? [
                  {
                    title: title.slice(0, 400),
                    detail:
                      typeof detail === 'string'
                        ? detail.slice(0, 400)
                        : undefined,
                  },
                ]
              : []
          })
        : undefined,
      ...(type === 'campus'
        ? {
            mapHref: mapLink(mapHref),
            routeHref: mapLink(routeHref, true),
          }
        : {}),
      href:
        typeof href === 'string'
          ? routes.has(href) ||
            (['schedule', 'lesson', 'free_time'].includes(type) && isScheduleHref(href)) ||
            (type === 'tasks' && isTaskViewHref(href)) ||
            (type === 'document' && isInternationalGuideHref(href))
            ? href
            : verifiedHttps(href)
          : undefined,
    })
  }
  const sources = data.sources.slice(0, 8).flatMap((item: unknown) => {
    const { title, url, verifiedOn, description } = object(item)
    const href = typeof url === 'string' ? verifiedHttps(url) : undefined
    return typeof title === 'string' && href
      ? [
          {
            title: title.slice(0, 240),
            url: href,
            ...(typeof description === 'string' && { description: description.slice(0, 240) }),
            verifiedOn:
              typeof verifiedOn === 'string' &&
              /^\d{4}-\d{2}-\d{2}$/.test(verifiedOn)
                ? verifiedOn
                : undefined,
          },
        ]
      : []
  })
  const context = object(data.context)
  const short = (value: unknown, limit: number) =>
    typeof value === 'string' && value.length <= limit ? value : undefined
  const list = (value: unknown, limit: number, size: number) =>
    Array.isArray(value)
      ? value.slice(0, size).flatMap((item) => short(item, limit) ?? [])
      : undefined
  const draft = object(context.taskDraft)
  const draftTitle = short(draft.title, 240)
  const draftPriority = draft.priority
  const taskDraft = (draftTitle !== undefined && (draftTitle.length > 0 || context.taskClarification === 'title')) && (draftPriority === 'low' || draftPriority === 'normal' || draftPriority === 'high')
    ? { title: draftTitle, priority: draftPriority,
        dueAt: typeof draft.dueAt === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(draft.dueAt) && Number.isFinite(Date.parse(draft.dueAt)) ? draft.dueAt : null,
        needsDate: draft.needsDate !== false,
        ...(typeof draft.subjectResolved === 'boolean' && { subjectResolved: draft.subjectResolved }) } as const
    : undefined
  const change = object(context.taskChange)
  const changeTarget = short(change.target, 240)
  const patch = object(change.patch)
  const title = readTaskTitle(patch.title)
  const taskChange = (context.taskClarification === 'date' || context.taskClarification === 'target') &&
    (change.kind === 'update_task' || change.kind === 'complete_task' || change.kind === 'delete_task') &&
    changeTarget !== undefined
    ? {
        kind: change.kind,
        target: changeTarget,
        patch: change.kind === 'update_task' ? {
          ...(title && { title }),
          ...(patch.dueAt === null || validTimestamp(patch.dueAt) ? { dueAt: patch.dueAt } : {}),
          ...(isTaskPriority(patch.priority) && { priority: patch.priority }),
        } : {},
      } as const
    : undefined
  const taskActions =
    Array.isArray(data.taskActions) && data.taskActions.length <= 4
      ? data.taskActions.flatMap((item) => readTaskAction(item) ?? [])
      : []
  const validBatch =
    taskActions.length >= 2 &&
    taskActions.length === (data.taskActions as unknown[]).length &&
    new Set(taskActions.map(({ id }) => id)).size === taskActions.length
  return {
    taskAction: readTaskAction(data.taskAction),
    ...(validBatch && { taskActions }),
    blocks,
    sources,
    context: {
      compound:
        context.compound === 'agenda' ||
        context.compound === 'task_window' ||
        context.compound === 'next_campus' ||
        context.compound === 'campus_day' ||
        context.compound === 'document_window'
          ? context.compound
          : undefined,
      tool: short(context.tool, 40),
      filter: short(context.filter, 24),
      lesson: short(context.lesson, 80),
      subject: short(context.subject, 240),
      subjects: list(context.subjects, 240, 16),
      taskIds: list(context.taskIds, 80, 12),
      taskDraft,
      ...(taskChange && { taskChange }),
      taskClarification:
        context.taskClarification === 'date' ||
        context.taskClarification === 'title' ||
        context.taskClarification === 'target' ||
        context.taskClarification === 'subject'
          ? context.taskClarification
          : undefined,
      documentIds: list(context.documentIds, 100, 2),
      periodEnd:
        typeof context.periodEnd === 'string'
          ? context.periodEnd.slice(0, 10)
          : undefined,
      date:
        typeof context.date === 'string'
          ? context.date.slice(0, 10)
          : undefined,
      group:
        typeof context.group === 'string'
          ? context.group.slice(0, 24)
          : undefined,
      campus:
        typeof context.campus === 'string'
          ? context.campus.slice(0, 80)
          : undefined,
      document:
        typeof context.document === 'string'
          ? context.document.slice(0, 100)
          : undefined,
      topic:
        typeof context.topic === 'string' && kinds.includes(context.topic)
          ? (context.topic as BlockKind)
          : undefined,
    },
  }
}

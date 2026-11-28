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
}
export interface AssistantMetadata {
  blocks: AssistantBlock[]
  sources: AssistantSource[]
  context: {
    date?: string
    periodEnd?: string
    group?: string
    campus?: string
    document?: string
    topic?: BlockKind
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

export function readAssistantMetadata(
  value: unknown,
): AssistantMetadata | undefined {
  const data = object(value)
  if (!Array.isArray(data.blocks) || !Array.isArray(data.sources))
    return undefined
  const blocks: AssistantBlock[] = []
  for (const item of data.blocks.slice(0, 8)) {
    const { type, title, summary, items, href } = object(item)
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
      href:
        typeof href === 'string'
          ? routes.has(href)
            ? href
            : verifiedHttps(href)
          : undefined,
    })
  }
  const sources = data.sources.slice(0, 8).flatMap((item: unknown) => {
    const { title, url, verifiedOn } = object(item)
    const href = typeof url === 'string' ? verifiedHttps(url) : undefined
    return typeof title === 'string' && href
      ? [
          {
            title: title.slice(0, 240),
            url: href,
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
  return {
    blocks,
    sources,
    context: {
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

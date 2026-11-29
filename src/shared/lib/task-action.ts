export const taskActionKinds = [
  'create_task',
  'update_task',
  'complete_task',
  'delete_task',
] as const
export type TaskActionKind = (typeof taskActionKinds)[number]
export type TaskActionDecision = 'confirm' | 'confirm_delete' | 'cancel'
export type TaskActionState =
  'awaiting_confirmation' | 'completed' | 'cancelled' | 'failed' | 'expired'

export interface TaskActionRequest {
  chatId: string
  answerId: string
  actionId: string
  decision: TaskActionDecision
}

export interface TaskActionValues {
  title: string
  dueAt: string | null
  priority: 'low' | 'normal' | 'high'
  status: 'pending' | 'completed'
}

export interface TaskAction {
  id: string
  kind: TaskActionKind
  state: TaskActionState
  expiresAt: string
  before: TaskActionValues | null
  after: TaskActionValues | null
}

export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

function record(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function timestamp(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 35 &&
    Number.isFinite(Date.parse(value))
  )
}

function values(value: unknown): TaskActionValues | null | undefined {
  if (value === null) return null
  const { title, dueAt, priority, status } = record(value)
  if (
    typeof title !== 'string' ||
    !title.trim() ||
    Array.from(title).length > 240 ||
    (dueAt !== null && !timestamp(dueAt)) ||
    (priority !== 'low' && priority !== 'normal' && priority !== 'high') ||
    (status !== 'pending' && status !== 'completed')
  )
    return undefined
  return { title, dueAt, priority, status }
}

export function readTaskAction(value: unknown): TaskAction | undefined {
  const {
    id,
    kind,
    state,
    expiresAt,
    before: rawBefore,
    after: rawAfter,
  } = record(value)
  const before = values(rawBefore)
  const after = values(rawAfter)
  if (
    typeof id !== 'string' ||
    !uuidPattern.test(id) ||
    (kind !== 'create_task' &&
      kind !== 'update_task' &&
      kind !== 'complete_task' &&
      kind !== 'delete_task') ||
    (state !== 'awaiting_confirmation' &&
      state !== 'completed' &&
      state !== 'cancelled' &&
      state !== 'failed' &&
      state !== 'expired') ||
    !timestamp(expiresAt) ||
    before === undefined ||
    after === undefined ||
    (kind === 'create_task' ? before !== null : before === null) ||
    (kind === 'delete_task' ? after !== null : after === null)
  )
    return undefined
  return { id, kind, state, expiresAt, before, after }
}

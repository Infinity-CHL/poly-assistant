import { readUuid, validTimestamp } from './data-validation.ts'
import { isTaskPriority, isTaskStatus, readTaskTitle } from './task-values.ts'

export { uuidPattern } from './data-validation.ts'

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

export type TaskProposalChanges = Omit<TaskActionValues, 'status'>

export interface TaskActionRequest {
  chatId: string
  answerId: string
  actionId: string
  decision: TaskActionDecision
  revised?: TaskProposalChanges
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
  editable?: true
  before: TaskActionValues | null
  after: TaskActionValues | null
}

function record(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function values(value: unknown): TaskActionValues | null | undefined {
  if (value === null) return null
  const { title: input, dueAt, priority, status } = record(value)
  const title = readTaskTitle(input)
  if (
    title === null ||
    (dueAt !== null && !validTimestamp(dueAt)) ||
    !isTaskPriority(priority) ||
    !isTaskStatus(status)
  )
    return undefined
  return { title, dueAt, priority, status }
}

export function readTaskProposalChanges(
  value: unknown,
): TaskProposalChanges | undefined {
  const row = record(value)
  const { title: input, dueAt, priority } = row
  const title = readTaskTitle(input)
  if (
    !title ||
    (dueAt !== null && !validTimestamp(dueAt)) ||
    !isTaskPriority(priority) ||
    Object.keys(row).length !== 3
  )
    return undefined
  return { title, dueAt, priority }
}

export function readTaskAction(value: unknown): TaskAction | undefined {
  const {
    id: rawId,
    kind,
    state,
    expiresAt,
    editable,
    before: rawBefore,
    after: rawAfter,
  } = record(value)
  const id = readUuid(rawId)
  const before = values(rawBefore)
  const after = values(rawAfter)
  if (
    id === null ||
    (kind !== 'create_task' &&
      kind !== 'update_task' &&
      kind !== 'complete_task' &&
      kind !== 'delete_task') ||
    (state !== 'awaiting_confirmation' &&
      state !== 'completed' &&
      state !== 'cancelled' &&
      state !== 'failed' &&
      state !== 'expired') ||
    !validTimestamp(expiresAt) ||
    before === undefined ||
    after === undefined ||
    (kind === 'create_task' ? before !== null : before === null) ||
    (kind === 'delete_task' ? after !== null : after === null)
  )
    return undefined
  return {
    id,
    kind,
    state,
    expiresAt,
    before,
    after,
    ...(editable === true && (kind === 'create_task' || kind === 'update_task')
      ? { editable }
      : {}),
  }
}

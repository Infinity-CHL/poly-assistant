import { validCalendarDate } from './data-validation.ts'
import { parseTaskEditor, readTaskTitle } from './task-values.ts'

const documentMarker = 'poly:international-document:v1'

export function isDocumentExpiryTask(task: { description?: string | null }) {
  return task.description === documentMarker
}

export function parseDocumentExpiryTask(
  titleValue: unknown,
  date: unknown,
  priority: unknown,
) {
  const title = readTaskTitle(titleValue)
  // Use only a generic document name. Do not accept identifiers or attachments.
  if (!title || !/^[\p{L}][\p{L}\p{M} \p{Pd}'’()]*$/u.test(title)) {
    return { field: 'title', error: true, draft: undefined } as const
  }
  if (!validCalendarDate(date)) {
    return { field: 'due-time', error: true, draft: undefined } as const
  }
  return parseTaskEditor({
    title,
    description: documentMarker,
    date,
    clock: '23:59',
    priority,
  })
}

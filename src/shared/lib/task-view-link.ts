const path = '/tasks'
const prefix = path + '?view='

export const taskViews = ['active', 'overdue', 'soon', 'undated', 'completed'] as const
export type TaskView = (typeof taskViews)[number]

export function readTaskView(value: unknown): TaskView | undefined {
  return taskViews.find((view) => view === value)
}

export function taskViewHref(view?: TaskView): string {
  return readTaskView(view) ? prefix + view : path
}

// Never put a task title, owner ID, or arbitrary query string into a chat link.
export function isTaskViewHref(value: unknown): boolean {
  return value === path || (typeof value === 'string' &&
    value.startsWith(prefix) && readTaskView(value.slice(prefix.length)) !== undefined)
}

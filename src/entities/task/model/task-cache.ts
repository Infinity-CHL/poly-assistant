import type { QueryClient } from '@tanstack/react-query'

export const tasksKey = (owner: string) => ['student-tasks', owner] as const

export function refreshTasks(cache: QueryClient, owner: string) {
  return cache.invalidateQueries({ queryKey: tasksKey(owner), exact: true })
}

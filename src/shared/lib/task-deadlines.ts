export const taskReminderWindowMs = 24 * 60 * 60 * 1000

interface DeadlineTask {
  status: string
  due_at: string | null
}

// Keep the rolling window distinct from a calendar day in Moscow.
// A deadline at the current instant is overdue, not upcoming.
export function taskDeadlinePhase(task: DeadlineTask, now: number) {
  if (task.status !== 'pending') return 'inactive' as const
  if (task.due_at === null) return 'undated' as const
  const due = Date.parse(task.due_at)
  if (!Number.isFinite(due) || !Number.isFinite(now)) return 'unknown' as const
  if (due <= now) return 'overdue' as const
  return due <= now + taskReminderWindowMs ? 'soon' as const : 'later' as const
}

export function taskDeadlineSummary(tasks: readonly DeadlineTask[], now: number) {
  const counts = { overdue: 0, soon: 0, undated: 0 }
  for (const task of tasks) {
    const phase = taskDeadlinePhase(task, now)
    if (phase === 'overdue' || phase === 'soon' || phase === 'undated')
      counts[phase] += 1
  }
  return counts
}

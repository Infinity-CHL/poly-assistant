import assert from 'node:assert/strict'
import { test } from 'node:test'
import { taskDeadlinePhase, taskDeadlineSummary, taskReminderWindowMs } from '../../src/shared/lib/task-deadlines.ts'
import { isTaskViewHref, taskViewHref } from '../../src/shared/lib/task-view-link.ts'
import { filtersForTaskView, makeStudyPlan } from '../../src/entities/task/model/study-plan.ts'
import { localizedTaskReminderBody, readTaskReminder } from '../../src/entities/notification/model/task-reminder.ts'
import { taskIntent } from '../../server/ai/student/tasks.ts'
import type { StudentTask } from '../../src/entities/task/model/task.ts'

const now = Date.parse('2026-12-11T19:00:00Z')
const task = (offset: number | null, status: StudentTask['status'] = 'pending'): Pick<StudentTask, 'status' | 'due_at' | 'title' | 'priority'> => ({
  status, due_at: offset === null ? null : new Date(now + offset).toISOString(), title: String(offset), priority: 'normal',
})
test('rolling deadline window is inclusive at the upper boundary, not at the current instant', () => {
  assert.equal(taskDeadlinePhase(task(0), now), 'overdue')
  assert.equal(taskDeadlinePhase(task(-1), now), 'overdue')
  assert.equal(taskDeadlinePhase(task(1), now), 'soon')
  assert.equal(taskDeadlinePhase(task(taskReminderWindowMs), now), 'soon')
  assert.equal(taskDeadlinePhase(task(taskReminderWindowMs + 1), now), 'later')
  assert.equal(taskDeadlinePhase(task(0, 'completed'), now), 'inactive')
  assert.equal(taskDeadlinePhase({ status: 'pending', due_at: 'bad' }, now), 'unknown')
  assert.deepEqual(taskDeadlineSummary([task(0), task(1), task(null), task(0, 'completed')], now), { overdue: 1, soon: 1, undated: 1 })
})
test('quick views filter only active tasks and keep the rolling window across midnight', () => {
  const rows = [task(0), task(1), task(taskReminderWindowMs), task(taskReminderWindowMs + 1), task(null), task(1, 'completed')]
  const plan = makeStudyPlan(rows, filtersForTaskView('soon'), now)
  assert.deepEqual(plan.groups.flatMap(group => group.tasks.map(item => item.title)), ['1', String(taskReminderWindowMs)])
  assert.deepEqual(plan.deadlines, { overdue: 1, soon: 2, undated: 1 })
  assert.deepEqual(taskIntent('мои дедлайны на ближайшие 24 часа'), { name: 'get_upcoming_deadlines', range: 'next_24h' })
  assert.deepEqual(taskIntent('my deadlines in the next 24 hours'), { name: 'get_upcoming_deadlines', range: 'next_24h' })
  assert.equal(taskIntent('admission application deadline in the next 24 hours'), undefined)
})
test('task links allow only canonical views', () => {
  assert.equal(taskViewHref('soon'), '/tasks?view=soon')
  for (const value of ['/tasks', '/tasks?view=overdue', '/tasks?view=completed']) assert(isTaskViewHref(value))
  for (const value of ['/tasks?view=soon&owner=123', '/tasks?view=unknown', '//tasks', 'https://other.example/tasks', '/tasks?view=soon#x']) assert(!isTaskViewHref(value))
})
test('notification links decode only known keys and preserve the original task title', () => {
  const reminder = readTaskReminder('task:123e4567-e89b-42d3-a456-426614174000:1797015600.000000:soon')
  assert(reminder)
  assert.equal(reminder.href, '/tasks?view=soon')
  assert.equal(readTaskReminder('task:wrong:1797015600:late'), undefined)
  assert.equal(readTaskReminder('task:123e4567-e89b-42d3-a456-426614174000:1797015600:other'), undefined)
  assert.match(localizedTaskReminderBody('Моя работа · 11.12.2026 22:00 (МСК)', reminder.deadline, 'en-GB'), /^Моя работа · .+ \(MSK\)$/u)
  assert.equal(localizedTaskReminderBody('Unrelated text', reminder.deadline, 'en-GB'), 'Unrelated text')
})

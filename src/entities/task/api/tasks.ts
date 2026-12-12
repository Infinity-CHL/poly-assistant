import { readUuid } from '@/shared/lib/data-validation'
import { isPastTaskDeadline, readTaskTitle, validTaskChanges } from '@/shared/lib/task-values'
import { queryOptions } from '@tanstack/react-query'
import type { TablesInsert } from '@/shared/api/database.types'
import { dataApiError } from '@/shared/api/query-errors'
import { requireSupabaseClient } from '@/shared/api/supabase'
import { tasksKey } from '../model/task-cache'
import type { StudentTask } from '../model/task'

export type TaskDraft = Pick<
  TablesInsert<'tasks'>,
  'title' | 'description' | 'due_at' | 'priority'
>

export function tasksQuery(owner: string) {
  return queryOptions({
    queryKey: tasksKey(owner),
    async queryFn({ signal }) {
      const client = requireSupabaseClient()
      const rows: StudentTask[] = []
      const size = 200
      for (let offset = 0; ; offset += size) {
        const { data, error, status } = await client
          .from('tasks')
          .select('*')
          .eq('owner_id', owner)
          .order('due_at', { ascending: true, nullsFirst: false })
          .order('id')
          .range(offset, offset + size - 1)
          .abortSignal(signal)
        if (error) throw dataApiError(error, status)
        rows.push(...data)
        if (data.length < size) return rows
      }
    },
  })
}

export const taskApi = {
  async create(draft: TaskDraft) {
    if (!readTaskTitle(draft.title) || !validTaskChanges(draft) || isPastTaskDeadline(draft.due_at, Date.now()))
      throw new Error('Проверьте поля задачи.')
    const { error, status } = await requireSupabaseClient()
      .from('tasks')
      .insert(draft)
    if (error) throw dataApiError(error, status)
  },
  async update(
    owner: string,
    id: string,
    changes: Partial<TaskDraft> & { status?: StudentTask['status'] },
  ) {
    if (!readUuid(owner) || !readUuid(id) || !validTaskChanges(changes))
      throw new Error('Проверьте поля задачи.')
    const { error } = await requireSupabaseClient()
      .from('tasks')
      .update(changes)
      .eq('id', id)
      .eq('owner_id', owner)
      .select('id')
      .single()
    if (error) throw error
  },
  async remove(owner: string, id: string) {
    if (!readUuid(owner) || !readUuid(id)) throw new Error('Задача недоступна.')
    const { error } = await requireSupabaseClient()
      .from('tasks')
      .delete()
      .eq('id', id)
      .eq('owner_id', owner)
      .select('id')
      .single()
    if (error) throw error
  },
}

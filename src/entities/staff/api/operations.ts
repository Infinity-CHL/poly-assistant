import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'
import { validTimestamp } from '@/shared/lib/data-validation'

function rows(value: unknown, limit: number) {
  if (!Array.isArray(value) || value.length > limit)
    throw new Error('Invalid operational result')
  return value.map((row: unknown) => {
    if (!row || typeof row !== 'object' || Array.isArray(row))
      throw new Error('Invalid operational row')
    return row as Record<string, unknown>
  })
}

export function staffOperationsQuery(owner: string) {
  return {
    queryKey: ['staff-operations', owner],
    gcTime: 0,
    retry: false,
    async queryFn({ signal }: { signal: AbortSignal }) {
      const result = await requireSupabaseClient()
        .rpc('get_admin_operations')
        .abortSignal(signal)
      if (result.error) throw dataApiError(result.error, result.status)
      const data = result.data
      if (!data || typeof data !== 'object' || Array.isArray(data))
        throw new Error('Invalid operations summary')
      return {
        sync: rows(data.sync, 20).flatMap((row) =>
          typeof row.id === 'string' &&
          typeof row.group_code === 'string' &&
          validTimestamp(row.finished_at)
            ? [
                {
                  id: row.id,
                  group: row.group_code,
                  at: row.finished_at,
                  exam: row.mode === 'session',
                  success: row.outcome === 'succeeded',
                },
              ]
            : [],
        ),
        knowledge: rows(data.knowledge, 30).flatMap((row) =>
          typeof row.id === 'string' && typeof row.title === 'string'
            ? [{ id: row.id, title: row.title }]
            : [],
        ),
        usage: rows(data.usage, 20).flatMap((row) =>
          typeof row.model === 'string' &&
          typeof row.provider === 'string' &&
          typeof row.attempts === 'number'
            ? [
                {
                  model: row.model,
                  provider: row.provider,
                  attempts: row.attempts,
                  tokens:
                    typeof row.recorded_tokens === 'number'
                      ? row.recorded_tokens
                      : null,
                },
              ]
            : [],
        ),
      }
    },
  }
}

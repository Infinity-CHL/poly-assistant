import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'

export function curatorAssignmentsQuery(owner: string, curator: string) {
  return {
    queryKey: ['staff-assignments', owner, curator],
    gcTime: 0,
    retry: false,
    async queryFn({ signal }: { signal: AbortSignal }) {
      const result = await requireSupabaseClient()
        .rpc('get_admin_curator_assignments', { p_curator: curator })
        .abortSignal(signal)
      if (result.error) throw dataApiError(result.error, result.status)
      return result.data
    },
  }
}

export function assignmentLogQuery(owner: string) {
  return {
    queryKey: ['staff-actions', owner],
    gcTime: 0,
    retry: false,
    async queryFn({ signal }: { signal: AbortSignal }) {
      const result = await requireSupabaseClient()
        .rpc('get_admin_assignment_log')
        .abortSignal(signal)
      if (result.error) throw dataApiError(result.error, result.status)
      return result.data
    },
  }
}

export async function setCuratorAssignment(input: {
  request: string
  curator: string
  group: string
  assigned: boolean
}) {
  const result = await requireSupabaseClient().rpc('set_curator_assignment', {
    p_request: input.request,
    p_curator: input.curator,
    p_group: input.group,
    p_assigned: input.assigned,
  })
  if (result.error) throw dataApiError(result.error, result.status)
}

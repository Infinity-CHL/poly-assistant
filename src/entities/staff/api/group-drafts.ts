import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'

export type GroupDraft = {
  id: string
  kind: 'announcement' | 'event'
  title: string
  body: string
  starts_at: string | null
  revision: number
}

export function groupDraftsQuery(owner: string, group: string) {
  return {
    queryKey: ['group-drafts', owner, group],
    retry: false,
    gcTime: 0,
    async queryFn({ signal }: { signal: AbortSignal }) {
      const result = await requireSupabaseClient()
        .rpc('get_group_drafts', { p_group: group })
        .abortSignal(signal)
      if (result.error) throw dataApiError(result.error, result.status)
      return result.data
    },
  }
}

export async function saveGroupDraft(group: string, draft: GroupDraft) {
  const result = await requireSupabaseClient().rpc('save_group_draft', {
    p_group: group,
    p_id: draft.id,
    p_revision: draft.revision,
    p_kind: draft.kind,
    p_title: draft.title,
    p_body: draft.body,
    p_starts_at: draft.starts_at,
  })
  if (result.error) throw dataApiError(result.error, result.status)
}

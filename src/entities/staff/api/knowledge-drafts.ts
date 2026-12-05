import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'
import { verifiedHttps } from '@/shared/lib/assistant-response'
import { validTimestamp } from '@/shared/lib/data-validation'

export function adminKnowledgeDraftQuery(owner: string, slug: string) {
  return {
    queryKey: ['admin-knowledge-draft', owner, slug],
    gcTime: 0,
    retry: false,
    async queryFn({ signal }: { signal: AbortSignal }) {
      const result = await requireSupabaseClient()
        .rpc('get_admin_knowledge_draft', { p_slug: slug })
        .abortSignal(signal)
      if (result.error) throw dataApiError(result.error, result.status)
      const draft = result.data
      if (
        !draft ||
        typeof draft !== 'object' ||
        Array.isArray(draft) ||
        typeof draft.title !== 'string' ||
        typeof draft.summary !== 'string' ||
        typeof draft.reviewNote !== 'string' ||
        typeof draft.revision !== 'number' ||
        !Number.isSafeInteger(draft.revision) ||
        draft.revision < 0 ||
        typeof draft.base !== 'string'
      )
        throw new Error('Invalid editorial draft')
      return {
        title: draft.title,
        summary: draft.summary,
        reviewNote: draft.reviewNote,
        revision: draft.revision,
        base: draft.base,
        sourceUrl:
          typeof draft.sourceUrl === 'string'
            ? verifiedHttps(draft.sourceUrl)
            : undefined,
        sourceChanged: draft.sourceChanged === true,
        savedAt: validTimestamp(draft.savedAt) ? draft.savedAt : null,
      }
    },
  }
}

export type EditorialDraft = Awaited<
  ReturnType<ReturnType<typeof adminKnowledgeDraftQuery>['queryFn']>
>

export async function saveAdminKnowledgeDraft(
  slug: string,
  draft: EditorialDraft,
) {
  const result = await requireSupabaseClient().rpc(
    'save_admin_knowledge_draft',
    {
      p_slug: slug,
      p_base: draft.base,
      p_revision: draft.revision,
      p_title: draft.title.trim(),
      p_summary: draft.summary.trim(),
      p_review_note: draft.reviewNote.trim(),
    },
  )
  if (result.error) throw dataApiError(result.error, result.status)
  if (result.data !== draft.revision + 1)
    throw new Error('Invalid saved revision')
}

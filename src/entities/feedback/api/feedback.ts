import { requireSupabaseClient } from '@/shared/api/supabase'
import { dataApiError } from '@/shared/api/query-errors'
import { readUuid, validTimestamp } from '@/shared/lib/data-validation'

export const feedbackCategories = {
  rating: 'Оценка приложения',
  bug: 'Ошибка',
  idea: 'Предложение',
  schedule: 'Расписание',
  assistant: 'Ответ ассистента',
} as const
export type FeedbackCategory = keyof typeof feedbackCategories

export class FeedbackSubmissionError extends Error {
  readonly key: 'feedbackDailyLimit' | 'feedbackInvalid' | 'feedbackFailed'

  constructor(key: 'feedbackDailyLimit' | 'feedbackInvalid' | 'feedbackFailed') {
    super(key)
    this.key = key
  }
}

export async function submitFeedback(input: {
  request: string
  category: FeedbackCategory
  rating: number | null
  comment: string
}) {
  const result = await requireSupabaseClient().rpc('submit_product_feedback', {
    p_request: input.request,
    p_category: input.category,
    p_rating: input.rating,
    p_comment: input.comment || null,
  })
  if (result.error) {
    if (result.error.message === 'feedback_daily_limit')
      throw new FeedbackSubmissionError('feedbackDailyLimit')
    if (result.error.code === '22023')
      throw new FeedbackSubmissionError('feedbackInvalid')
    throw new FeedbackSubmissionError('feedbackFailed')
  }
}

export function adminFeedbackQuery(owner: string) {
  return {
    queryKey: ['staff-feedback', owner],
    gcTime: 0,
    retry: false,
    async queryFn({ signal }: { signal: AbortSignal }) {
      const result = await requireSupabaseClient()
        .rpc('get_admin_feedback')
        .abortSignal(signal)
      if (result.error) throw dataApiError(result.error, result.status)
      const data = result.data
      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        typeof data.received !== 'number' ||
        typeof data.rated !== 'number' ||
        (data.average !== null && typeof data.average !== 'number') ||
        !Array.isArray(data.items) ||
        data.items.length > 50
      )
        throw new Error('Invalid feedback summary')
      return {
        received: data.received,
        rated: data.rated,
        average: data.average,
        items: data.items.map((row) => {
          if (
            !row ||
            typeof row !== 'object' ||
            Array.isArray(row) ||
            typeof row.category !== 'string' ||
            !Object.hasOwn(feedbackCategories, row.category) ||
            (row.rating !== null && typeof row.rating !== 'number') ||
            (row.comment !== null && typeof row.comment !== 'string') ||
            !validTimestamp(row.created_at)
          )
            throw new Error('Invalid feedback row')
          const id = readUuid(row.id)
          if (!id) throw new Error('Invalid feedback ID')
          return {
            id,
            label: feedbackCategories[row.category as FeedbackCategory],
            comment: row.comment,
            rating: row.rating,
            createdAt: row.created_at,
            reviewed: validTimestamp(row.reviewed_at),
          }
        }),
      }
    },
  }
}

export async function reviewFeedback(id: string) {
  const result = await requireSupabaseClient().rpc('review_product_feedback', {
    p_id: id,
  })
  if (result.error) throw dataApiError(result.error, result.status)
}

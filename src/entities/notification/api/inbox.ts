import {dataApiError, isAccessError} from '@/shared/api/query-errors'
import { queryOptions } from '@tanstack/react-query'
import { requireSupabaseClient } from '@/shared/api/supabase'

export const inboxKey = (owner: string) => ['student-inbox', owner] as const
export const inboxPageSize = 30

export function inboxQuery(owner: string, unreadOnly = false, page = 0) {
  return queryOptions({
    queryKey: [...inboxKey(owner), unreadOnly, page],
    staleTime: 30_000,
    async queryFn({ signal, client: cache }) {
      const client = requireSupabaseClient()
      const refreshError = await cache.fetchQuery({
        queryKey: [...inboxKey(owner), 'refresh'],
        staleTime: 10_000,
        retry: false,
        queryFn: async ({signal: refreshSignal}) => {
          const {error,status} = await client.rpc('refresh_student_notifications').abortSignal(refreshSignal)
          return error ? dataApiError(error, status) : null
        },
      })
      if (signal.aborted) throw signal.reason
      if (isAccessError(refreshError)) throw refreshError
      const recentQuery = client
          .from('notifications')
          .select('id,title,body,read_at,created_at,dedupe_key')
          .eq('owner_id', owner)
          .is('dismissed_at', null)
          .order('created_at', { ascending: false })
          .order('id')
          .range(page * inboxPageSize, (page + 1) * inboxPageSize)
          .abortSignal(signal)
      if (unreadOnly) recentQuery.is('read_at', null)
      const [recent, unread] = await Promise.all([
        recentQuery,
        client
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('owner_id', owner)
          .is('read_at', null)
          .is('dismissed_at', null)
          .abortSignal(signal),
      ])
      if (recent.error) throw dataApiError(recent.error, recent.status)
      if (unread.error) throw dataApiError(unread.error, unread.status)
      if (unread.count === null) throw new Error('Inbox count is unavailable')
      return {
        items: recent.data.slice(0, inboxPageSize),
        more: recent.data.length > inboxPageSize,
        unread: unread.count,
        refreshError,
      }
    },
  })
}

export async function markNotificationsRead(owner: string, id?: string) {
  const query = requireSupabaseClient()
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('owner_id', owner)
    .is('read_at', null)
    .is('dismissed_at', null)
  if (id) query.eq('id', id)
  const { error } = await query
  if (error) throw error
}

export async function dismissNotification(owner: string, id: string) {
  const { error } = await requireSupabaseClient()
    .from('notifications')
    .update({ dismissed_at: new Date().toISOString() })
    .eq('owner_id', owner)
    .eq('id', id)
  if (error) throw error
}

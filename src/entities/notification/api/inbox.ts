import {dataApiError, isAccessError} from '@/shared/api/query-errors'
import { queryOptions } from '@tanstack/react-query'
import { requireSupabaseClient } from '@/shared/api/supabase'

export const inboxKey = (owner: string) => ['student-inbox', owner] as const

export function inboxQuery(owner: string) {
  return queryOptions({
    queryKey: inboxKey(owner),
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
      const [recent, unread] = await Promise.all([
        client
          .from('notifications')
          .select('id,title,body,read_at,created_at,dedupe_key')
          .eq('owner_id', owner)
          .order('created_at', { ascending: false })
          .order('id')
          .limit(100)
          .abortSignal(signal),
        client
          .from('notifications')
          .select('id', { count: 'exact', head: true })
          .eq('owner_id', owner)
          .is('read_at', null)
          .abortSignal(signal),
      ])
      if (recent.error) throw dataApiError(recent.error, recent.status)
      if (unread.error) throw dataApiError(unread.error, unread.status)
      if (unread.count === null) throw new Error('Inbox count is unavailable')
      return {
        items: recent.data,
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
  if (id) query.eq('id', id)
  const { error } = await query
  if (error) throw error
}

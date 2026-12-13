import { useQuery } from '@tanstack/react-query'
import { inboxQuery } from '@/entities/notification'
import {
  isTemporaryQueryError,
  readableQueryData,
} from '@/shared/api/query-errors'

export function useStudentInbox(owner: string, live = false) {
  const inbox = useQuery({
    ...inboxQuery(owner),
    enabled: Boolean(owner),
    refetchInterval: (query) =>
      live && (!query.state.error || isTemporaryQueryError(query.state.error))
        ? 60_000
        : false,
  })
  const data = readableQueryData(inbox)
  return {
    inbox,
    data,
    unread: data?.unread,
    failed: inbox.isError,
  }
}

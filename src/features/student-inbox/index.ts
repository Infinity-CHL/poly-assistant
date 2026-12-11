import { useQuery } from '@tanstack/react-query'
import { inboxQuery } from '@/entities/notification'
import { useReleaseReceipts, useReleases } from '@/entities/release'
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
  const { releases, ready, unavailable } = useReleases()
  const receipts = useReleaseReceipts(owner)
  const published = releases.filter((release) => release.sha !== null)
  const unread =
    data && ready && receipts.seen
      ? data.unread +
        published.filter(({ version }) => !receipts.seen?.includes(version))
          .length
      : undefined
  return {
    inbox,
    data,
    published,
    receipts,
    unread,
    failed: inbox.isError || unavailable || receipts.unavailable,
  }
}

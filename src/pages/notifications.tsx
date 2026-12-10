import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useReleases } from '@/entities/release'
import { ReleaseInbox } from '@/widgets/release-updates'
import { useAuth } from '@/features/auth'
import {
  inboxKey,
  inboxQuery,
  markNotificationsRead,
} from '@/entities/notification'
import { queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { Badge, Card } from '@/shared/ui/surfaces'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { EmptyState, ErrorState } from '@/shared/ui/states'

export default function NotificationsPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ru'
  const formatDate = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'ru-RU', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Moscow',
  })
  const owner = useAuth().user?.id ?? ''
  const client = useQueryClient()
  const inbox = useQuery({ ...inboxQuery(owner), enabled: Boolean(owner) })
  const data = readableQueryData(inbox)
  const published = useReleases().releases.filter((release) => release.sha !== null)
  const read = useMutation({
    mutationFn: (id: string | undefined) => markNotificationsRead(owner, id),
    onSuccess: () => client.invalidateQueries({ queryKey: inboxKey(owner) }),
  })
  return (
    <>
      <ReleaseInbox owner={owner} releases={published} />
      {Boolean(data?.unread) && (
        <div className="mb-6 flex justify-end">
          <Button
            variant="secondary"
            loading={read.isPending}
            onClick={() => read.mutate(undefined)}
          >
            <Icon name="check" />
            {t('markAllRead')}
          </Button>
        </div>
      )}
      {inbox.isPending && (
        <SkeletonStatus
          label={t('notificationsLoading')}
          className="grid max-w-3xl gap-3"
        >
          {[0, 1, 2].map((index) => (
            <Card key={index}>
              <Skeleton className="h-6 w-48" />
              <Skeleton className="mt-1 h-5 w-3/4" />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <Skeleton className="w-24" />
                <Skeleton className="h-11 w-24 rounded-full" />
              </div>
            </Card>
          ))}
        </SkeletonStatus>
      )}
      {inbox.isError && (
        <ErrorState
          message={queryErrorMessage(inbox.error, t('notificationsError'), Boolean(data?.items.length), language)}
          retry={() => void inbox.refetch()}
        />
      )}
      {read.isError && (
        <ErrorState
          message={t('notificationsMarkError')}
          retry={() => read.mutate(read.variables)}
        />
      )}
      {!inbox.isError && data?.refreshError && (
        <ErrorState
          message={t('notificationsRefreshError')}
          retry={() => void inbox.refetch()}
        />
      )}
      {!inbox.isError && data && !data.items.length && !published.length && (
        <EmptyState
          icon="notifications"
          title={t('notificationsEmpty')}
          description={t('notificationsEmptyHint')}
        />
      )}
      {data?.items.length ? (
        <ul className="grid max-w-3xl gap-3">
          {data.items.map((item) => (
            <li key={item.id} className="motion-notice">
              <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="min-w-0 wrap-anywhere text-h3 font-semibold">{item.title}</h2>
                  {!item.read_at && <Badge tone="brand">{t('newNotification')}</Badge>}
                </div>
                <p className="mt-1 wrap-anywhere">{item.body}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <time
                    dateTime={item.created_at}
                    className="text-sm text-muted-foreground"
                  >
                    {formatDate.format(new Date(item.created_at))}
                  </time>
                  {!item.read_at && (
                    <Button
                      variant="ghost"
                      disabled={read.isPending}
                      onClick={() => read.mutate(item.id)}
                    >
                      {t('markRead')}
                    </Button>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  )
}

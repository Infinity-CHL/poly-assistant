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

const formatDate = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Moscow',
})

export default function NotificationsPage() {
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
            Прочитать все
          </Button>
        </div>
      )}
      {inbox.isPending && (
        <SkeletonStatus
          label="Загружаем уведомления…"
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
          message={queryErrorMessage(inbox.error, 'Не удалось загрузить уведомления.', Boolean(data?.items.length))}
          retry={() => void inbox.refetch()}
        />
      )}
      {read.isError && (
        <ErrorState
          message="Не удалось отметить уведомления."
          retry={() => read.mutate(read.variables)}
        />
      )}
      {!inbox.isError && data?.refreshError && (
        <ErrorState
          message="Не удалось проверить новые события."
          retry={() => void inbox.refetch()}
        />
      )}
      {!inbox.isError && data && !data.items.length && !published.length && (
        <EmptyState
          icon="notifications"
          title="Уведомлений пока нет"
          description="Здесь появятся напоминания о дедлайнах и подтверждённые изменения расписания."
        />
      )}
      {data?.items.length ? (
        <ul className="grid max-w-3xl gap-3">
          {data.items.map((item) => (
            <li key={item.id} className="motion-notice">
              <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="min-w-0 wrap-anywhere text-h3 font-semibold">{item.title}</h2>
                  {!item.read_at && <Badge tone="brand">Новое</Badge>}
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
                      Прочитано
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

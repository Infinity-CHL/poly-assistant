import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import {
  inboxKey,
  inboxQuery,
  markNotificationsRead,
} from '@/entities/notification'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { PageHeader } from '@/shared/ui/page-heading'
import { Badge, Card } from '@/shared/ui/surfaces'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'

const formatDate = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Moscow',
})

export default function NotificationsPage() {
  const owner = useAuth().user?.id ?? ''
  const client = useQueryClient()
  const inbox = useQuery({ ...inboxQuery(owner), enabled: Boolean(owner) })
  const read = useMutation({
    mutationFn: (id: string | undefined) => markNotificationsRead(owner, id),
    onSuccess: () => client.invalidateQueries({ queryKey: inboxKey(owner) }),
  })
  return (
    <>
      <PageHeader
        title="Уведомления"
        action={
          Boolean(inbox.data?.unread) && (
            <Button
              variant="secondary"
              loading={read.isPending}
              onClick={() => read.mutate(undefined)}
            >
              <Icon name="check" />
              Прочитать все
            </Button>
          )
        }
      />
      {inbox.isPending && <LoadingState label="Загружаем уведомления…" />}
      {inbox.isError && (
        <ErrorState
          message="Не удалось загрузить уведомления."
          retry={() => void inbox.refetch()}
        />
      )}
      {read.isError && (
        <ErrorState
          message="Не удалось отметить уведомления."
          retry={() => read.mutate(read.variables)}
        />
      )}
      {inbox.data?.refreshUnavailable && (
        <ErrorState
          message="Не удалось проверить новые события."
          retry={() => void inbox.refetch()}
        />
      )}
      {inbox.isSuccess && !inbox.data.items.length && (
        <EmptyState
          icon="notifications"
          title="Уведомлений пока нет"
          description="Здесь появятся напоминания о дедлайнах и подтверждённые изменения расписания."
        />
      )}
      {inbox.data?.items.length ? (
        <ul className="grid max-w-3xl gap-3">
          {inbox.data.items.map((item) => (
            <li key={item.id}>
              <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-h3 font-semibold">{item.title}</h2>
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

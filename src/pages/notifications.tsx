import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useStudentInbox } from '@/features/student-inbox'
import { ReleaseInbox } from '@/widgets/release-updates'
import { useAuth } from '@/features/auth'
import { tasksQuery } from '@/entities/task'
import { taskDeadlineSummary } from '@/shared/lib/task-deadlines'
import { taskViewHref } from '@/shared/lib/task-view-link'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import {
  inboxKey,
  markNotificationsRead,
  readTaskReminder,
  localizedTaskReminderBody,
} from '@/entities/notification'
import { queryErrorMessage } from '@/shared/api/query-errors'
import { Button, ButtonLink } from '@/shared/ui/button'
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
  const { inbox, data, published, receipts, unread } = useStudentInbox(owner)
  const now = useMinuteClock()
  const taskQuery = useQuery({ ...tasksQuery(owner), enabled: Boolean(owner) })
  const deadlines = taskQuery.isSuccess && !taskQuery.isFetching
    ? taskDeadlineSummary(taskQuery.data, now)
    : undefined
  const read = useMutation({
    mutationFn: async (id: string | undefined) => {
      if (id) return markNotificationsRead(owner, id)
      const unreadReleases = published.filter(({ version }) => !receipts.seen?.includes(version)).map(({ version }) => version)
      if (data?.unread) await markNotificationsRead(owner)
      if (receipts.ready && unreadReleases.length) await receipts.markAllRead(unreadReleases)
    },
    onSettled: () => client.invalidateQueries({ queryKey: inboxKey(owner) }),
  })
  return (
    <>
      <ReleaseInbox releases={published} receipts={receipts} />
      {deadlines && (deadlines.overdue > 0 || deadlines.soon > 0) && (
        <Card className="mb-4 max-w-3xl">
          <h2 className="text-h3 font-semibold">{t('taskReminderOverview')}</h2>
          <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">{t('taskReminderHint')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {deadlines.overdue > 0 && <ButtonLink variant="outline" to={taskViewHref('overdue')}>{t('taskGroupOverdue')} {deadlines.overdue}</ButtonLink>}
            {deadlines.soon > 0 && <ButtonLink variant="outline" to={taskViewHref('soon')}>{t('taskDueSoon')} {deadlines.soon}</ButtonLink>}
          </div>
        </Card>
      )}
      {taskQuery.isError && <p className="mb-3 text-sm text-muted-foreground">{t('taskReminderUnavailable')}</p>}
      {Boolean(unread) && (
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
      {!inbox.isError && data && !data.items.length && !published.length && !(deadlines?.overdue || deadlines?.soon) && (
        <EmptyState
          icon="notifications"
          title={t('notificationsEmpty')}
          description={t('notificationsEmptyHint')}
        />
      )}
      {data?.items.length ? (
        <ul className="grid max-w-3xl gap-3">
          {data.items.map((item) => {
            const reminder = readTaskReminder(item.dedupe_key)
            return (
            <li key={item.id} className="motion-notice">
              <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="min-w-0 wrap-anywhere text-h3 font-semibold">{reminder ? t(reminder.kind === 'late' ? 'taskReminderLateTitle' : 'taskReminderSoonTitle') : item.title}</h2>
                  {!item.read_at && <Badge tone="brand">{t('newNotification')}</Badge>}
                </div>
                <p className="mt-1 wrap-anywhere">{reminder && language === 'en' ? localizedTaskReminderBody(item.body, reminder.deadline, 'en-GB') : item.body}</p>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <time
                    dateTime={item.created_at}
                    className="text-sm text-muted-foreground"
                  >
                    {formatDate.format(new Date(item.created_at))}
                  </time>
                  {reminder && <ButtonLink variant="ghost" to={reminder.href}>{t('openStudyPlan')}</ButtonLink>}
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
            )
          })}
        </ul>
      ) : null}
    </>
  )
}

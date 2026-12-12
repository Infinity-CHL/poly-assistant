import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import { tasksQuery } from '@/entities/task'
import { taskDeadlineSummary } from '@/shared/lib/task-deadlines'
import { taskViewHref } from '@/shared/lib/task-view-link'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import {
  inboxKey,
  inboxQuery,
  dismissNotification,
  markNotificationsRead,
  readTaskReminder,
  localizedTaskReminderBody,
} from '@/entities/notification'
import { queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
import { moscowDay } from '@/shared/lib/student-date'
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
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [page, setPage] = useState(0)
  const inbox = useQuery({ ...inboxQuery(owner, unreadOnly, page), enabled: Boolean(owner) })
  const data = readableQueryData(inbox)
  const unread = data?.unread
  const dateHeading = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'ru-RU', {
    dateStyle: 'long', timeZone: 'Europe/Moscow',
  })
  const now = useMinuteClock()
  const taskQuery = useQuery({ ...tasksQuery(owner), enabled: Boolean(owner) })
  const deadlines = taskQuery.isSuccess && !taskQuery.isFetching
    ? taskDeadlineSummary(taskQuery.data, now)
    : undefined
  const read = useMutation({
    mutationFn: ({ id, dismiss }: { id?: string; dismiss?: boolean }) =>
      dismiss && id ? dismissNotification(owner, id) : markNotificationsRead(owner, id),
    onSettled: () => client.invalidateQueries({ queryKey: inboxKey(owner) }),
  })
  return (
    <>
      <div className="mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label={t('notificationsFilter')} className="flex flex-wrap gap-1">
          {[false, true].map((filter) => (
            <Button key={String(filter)} variant={filter === unreadOnly ? 'secondary' : 'ghost'}
              aria-pressed={filter === unreadOnly}
              onClick={() => { setUnreadOnly(filter); setPage(0) }}>
              {t(filter ? 'notificationsUnread' : 'taskAll')}
            </Button>
          ))}
        </div>
        {Boolean(unread) && <Button variant="secondary" loading={read.isPending} onClick={() => read.mutate({})}>
          <Icon name="check" />{t('markAllRead')}
        </Button>}
      </div>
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
          retry={() => { if (read.variables) read.mutate(read.variables) }}
        />
      )}
      {!inbox.isError && data?.refreshError && (
        <ErrorState
          message={t('notificationsRefreshError')}
          retry={() => void inbox.refetch()}
        />
      )}
      {!inbox.isError && data && !data.items.length && (
        <EmptyState
          icon="notifications"
          title={t(unreadOnly ? 'notificationsNoUnread' : 'notificationsEmpty')}
          description={unreadOnly ? t('notificationsEmptyUnreadHint') : t('notificationsEmptyHint')}
        />
      )}
      {data?.items.length ? (
        <ul className="grid max-w-3xl gap-3">
          {data.items.map((item, index) => {
            const reminder = readTaskReminder(item.dedupe_key)
            const date = new Date(item.created_at)
            const previous = data.items[index - 1]
            const startsDay = !previous || moscowDay(date) !== moscowDay(new Date(previous.created_at))
            return (
            <li key={item.id} className="motion-notice">
              {startsDay && <h2 className="mb-2 mt-1 text-sm font-semibold text-muted-foreground">{dateHeading.format(date)}</h2>}
              <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="min-w-0 wrap-anywhere text-h3 font-semibold">{reminder ? t(reminder.kind === 'late' ? 'taskReminderLateTitle' : 'taskReminderSoonTitle') : item.title}</h3>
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
                      onClick={() => read.mutate({ id: item.id })}
                    >
                      {t('markRead')}
                    </Button>
                  )}
                  <Button variant="ghost" disabled={read.isPending} onClick={() => read.mutate({ id: item.id, dismiss: true })}>
                    {t('notificationsDismiss')}
                  </Button>
                </div>
              </Card>
            </li>
            )
          })}
        </ul>
      ) : null}
      {(page > 0 || data?.more) && (
        <div className="mt-3 flex max-w-3xl flex-wrap items-center gap-2">
          {page > 0 && <Button variant="outline" onClick={() => setPage(page - 1)}>{t('notificationsPrevious')}</Button>}
          {data?.more && <Button variant="outline" onClick={() => setPage(page + 1)}>{t('notificationsMore')}</Button>}
        </div>
      )}
    </>
  )
}

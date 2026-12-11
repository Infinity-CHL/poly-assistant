import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { campusCodeForRoom } from '@/entities/campus'
import { scheduleQueries, type ScheduleSelection } from '@/entities/schedule'
import { tasksQuery } from '@/entities/task'
import { useSemesterSchedule } from '@/features/smart-day'
import { readableQueryData } from '@/shared/api/query-errors'
import { routes } from '@/shared/config/routes'
import { useLanguage } from '@/shared/i18n'
import { addCalendarDays } from '@/shared/lib/moscow-date'
import { scheduleHref } from '@/shared/lib/schedule-link'
import { smartDay } from '@/shared/lib/smart-day'
import { moscowClock, moscowDateLabel, moscowDay } from '@/shared/lib/student-date'
import { taskViewHref } from '@/shared/lib/task-view-link'
import { universityLinks } from '@/shared/lib/university-links'
import { Button } from '@/shared/ui/button'
import { SectionHeader } from '@/shared/ui/page-heading'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { Badge, Card } from '@/shared/ui/surfaces'

const linkStyle = 'inline-flex min-h-11 items-center font-semibold text-accent-foreground hover:underline'
const muted = 'text-sm text-muted-foreground'
const displayTime = (instant: number) => moscowClock(new Date(instant).toISOString())

export function SmartDashboard({ owner, selection, now }: {
  owner: string; selection: ScheduleSelection; now: number
}) {
  const { t } = useTranslation('smartDay')
  const { t: common } = useTranslation()
  const { language } = useLanguage()
  const day = moscowDay(new Date(now))
  const end = addCalendarDays(day, 1)
  const enabled = Boolean(owner && selection.groupId)
  const lessons = useQuery({ ...scheduleQueries.day(owner, selection, day), enabled })
  const coverage = useQuery({ ...scheduleQueries.coverageRange(owner, selection.groupId, day, end, 'regular'), enabled })
  const upcoming = useQuery({
    ...scheduleQueries.next(owner, selection), enabled,
    refetchInterval: 60_000,
  })
  const tasks = useQuery({ ...tasksQuery(owner), enabled: Boolean(owner) })
  const session = useSemesterSchedule(owner, selection, day, now)
  const taskData = readableQueryData(tasks)
  const snapshot = smartDay({
    day, now, owner, rows: readableQueryData(lessons), scopes: readableQueryData(coverage),
    tasks: taskData, subgroup: selection.subgroupId, campus: campusCodeForRoom,
  })
  const fallback = readableQueryData(upcoming)
  const next = snapshot.current?.row ?? snapshot.next?.row ??
    (Date.parse(fallback?.starts_at ?? '') > now ? fallback : undefined)
  const scheduleFailed = lessons.isError || coverage.isError
  const schedulePending = enabled && (lessons.isPending || coverage.isPending)
  const exam = session.events[0]
  const first = snapshot.lessons[0]
  return (
    <div className="grid min-w-0 gap-4">
      <section>
        <SectionHeader title={t('day')} action={<Link className={linkStyle} to={scheduleHref(day)}>{common('homeAllClasses')}</Link>} />
        <Card className="grid min-w-0 gap-3">
          {schedulePending ? (
            <SkeletonStatus label={common('homeLoadingClasses')}><Skeleton className="h-16 w-full" /></SkeletonStatus>
          ) : (
            <>
              {scheduleFailed && <p role="status">{common('homeClassRefreshError')}{' '}
                <Button variant="ghost" onClick={() => void Promise.all([lessons.refetch(), coverage.refetch()])}>{common('retry')}</Button>
              </p>}
              {snapshot.state !== 'confirmed' && <p className={muted}>{t(snapshot.state)}{' '}
                <a className={linkStyle} href={universityLinks.schedule}>{common('homeOfficial')}</a>
              </p>}
              {snapshot.uncertain && <p className={muted}>{t('uncertain')}</p>}
              {first && snapshot.latestEnd !== undefined && (
                <p>{t('classes', { count: snapshot.lessons.length })}{' · '}
                  {t('firstLast', { first: displayTime(first.start), last: displayTime(snapshot.latestEnd) })}
                </p>
              )}
              {snapshot.state === 'confirmed' && !snapshot.lessons.length && !snapshot.uncertain && <p>{t('noClasses')}</p>}
              {next?.starts_at && <p className="grid gap-1">
                <span><Badge tone="brand">{t(snapshot.current ? 'current' : 'next')}</Badge></span>
                <Link className={linkStyle} to={scheduleHref(moscowDay(new Date(next.starts_at)))}>
                  {next.subject_name || common('homeClass')}
                </Link>
                <span className={muted}>{moscowDateLabel(new Date(next.starts_at), language)}, {moscowClock(next.starts_at)}</span>
              </p>}
            </>
          )}
        </Card>
      </section>
      {snapshot.agenda.length > 0 && (
        <section>
          <SectionHeader title={t('timeline')} />
          <Card><ol className="divide-y divide-border">
            {snapshot.agenda.map((item, index) => (
              <li className="flex flex-wrap items-baseline gap-x-3 py-2" key={item.kind + (item.kind === 'lesson' ? item.lesson.row.id ?? index : item.task.id)}>
                <time dateTime={new Date(item.at).toISOString()} className={muted}>{displayTime(item.at)}</time>
                <Link className={linkStyle} to={item.kind === 'lesson' ? scheduleHref(day) : routes.tasks}>
                  {item.kind === 'lesson' ? item.lesson.row.subject_name || common('homeClass') : item.task.title}
                </Link>
                {item.kind === 'task' && <span className={muted}>{t('due')}</span>}
              </li>
            ))}
          </ol></Card>
        </section>
      )}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <section>
          <SectionHeader title={t('priority')} action={<Link className={linkStyle} to={routes.tasks}>{common('homeAllTasks')}</Link>} />
          <Card>
            {tasks.isPending ? (
              <SkeletonStatus label={common('homeLoadingTasks')}><Skeleton className="h-16 w-full" /></SkeletonStatus>
            ) : (
              <>
                {tasks.isError && <p role="status">{common('homeDeadlineError')}{' '}
                  <Button variant="ghost" onClick={() => void tasks.refetch()}>{common('retry')}</Button>
                </p>}
                {taskData && (snapshot.priorities.length ? (
                  <>
                    {snapshot.overdue.length > 0 && <Link className={linkStyle} to={taskViewHref('overdue')}>{t('overdue', { count: snapshot.overdue.length })}</Link>}
                    <ul>{snapshot.priorities.slice(0, 3).map((task) => (
                      <li key={task.id}>
                        <Link className={linkStyle} to={routes.tasks}>{task.title}</Link>
                        {task.due_at && Number.isFinite(Date.parse(task.due_at)) && (
                          <p className={muted}>{moscowDateLabel(new Date(task.due_at), language)}, {moscowClock(task.due_at)}</p>
                        )}
                      </li>
                    ))}</ul>
                  </>
                ) : <p>{t('noTasks')}</p>)}
              </>
            )}
          </Card>
        </section>
        <section>
          <SectionHeader title={t('windows')} />
          <Card className="space-y-2">
            {snapshot.state !== 'confirmed' || snapshot.uncertain ? <p className={muted}>{t('unknownWindows')}</p> : (
              <>
                {snapshot.windows.length === 0 && <p className={muted}>{t('noWindows')}</p>}
                <ul className="space-y-2">
                  {snapshot.windows.map((gap) => {
                    const candidate = gap.end > now && snapshot.priorities.find((task) => !task.due_at || Date.parse(task.due_at) >= gap.end)
                    return <li key={gap.start}>
                      <p className="font-semibold">{displayTime(gap.start)}–{displayTime(gap.end)} · {t('minutes', { count: gap.minutes })}</p>
                      {gap.travel && <p className={muted}>{t('travel')}</p>}
                      {candidate && <p className={muted}>{t('taskSuggestion', { title: candidate.title })}</p>}
                    </li>
                  })}
                </ul>
                {snapshot.breaks.length > 0 && (
                  <><h3 className="font-semibold">{t('breaks')}</h3>
                    <ul className={muted}>{snapshot.breaks.map((gap) => (
                      <li key={gap.start}>{displayTime(gap.start)}–{displayTime(gap.end)} · {t('minutes', { count: gap.minutes })}{gap.travel && ' · ' + t('travel')}</li>
                    ))}</ul>
                  </>
                )}
              </>
            )}
          </Card>
        </section>
      </div>
      <section>
        <SectionHeader title={t('session')} action={<Link className={linkStyle} to={routes.semester}>{t('semester')}</Link>} />
        <Card>
          {session.pending ? <SkeletonStatus label={common('loading')}><Skeleton className="h-11 w-full" /></SkeletonStatus> :
            exam ? <p>{exam.row.subject_name} · {moscowDateLabel(new Date(exam.start), language)} · {displayTime(exam.start)}</p> :
              <p className={muted}>{t('sessionUnknown')}</p>}
          {session.stale && <p className={muted}>{t('stale')}</p>}
          {session.partial && exam && <p className={muted}>{t('unconfirmed')}</p>}
          {exam?.uncertain && <p className={muted}>{t('uncertain')}</p>}
        </Card>
      </section>
    </div>
  )
}

import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { campusCodeForRoom, campusQuery, verifiedCampuses } from '@/entities/campus'
import { scheduleQueries, type ScheduleSelection } from '@/entities/schedule'
import { tasksQuery } from '@/entities/task'
import { useSemesterSchedule } from '@/features/smart-day'
import { readableQueryData } from '@/shared/api/query-errors'
import { routes } from '@/shared/config/routes'
import { useLanguage } from '@/shared/i18n'
import { addCalendarDays } from '@/shared/lib/moscow-date'
import { scheduleHref } from '@/shared/lib/schedule-link'
import { lessonLocationLabel, lessonTypeLabel } from '@/shared/lib/schedule-language'
import { smartDay } from '@/shared/lib/smart-day'
import { moscowClock, moscowDateLabel, moscowDay } from '@/shared/lib/student-date'
import { taskViewHref } from '@/shared/lib/task-view-link'
import { universityLinks } from '@/shared/lib/university-links'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { SectionHeader } from '@/shared/ui/page-heading'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { Badge, Card } from '@/shared/ui/surfaces'

const linkStyle = 'inline-flex min-h-11 items-center gap-1 font-semibold text-accent-foreground hover:underline'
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
  const upcoming = useQuery({ ...scheduleQueries.next(owner, selection), enabled, refetchInterval: 60_000 })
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
  const directory = useQuery({ ...campusQuery, enabled: Boolean(next?.room_id) })
  const venue = readableQueryData(directory)
  const room = venue?.rooms.find((item) => item.id === next?.room_id)
  const building = venue?.buildings.find((item) => item.id === room?.building_id)
  const prefix = campusCodeForRoom(next?.location_label ?? '')
  const campus = verifiedCampuses.find(({ code }) =>
    code === (building && prefix && building.code !== prefix ? undefined : building?.code ?? prefix))
  const exam = session.events[0]
  const waiting = enabled && (lessons.isPending || coverage.isPending)
  const failed = lessons.isError || coverage.isError || upcoming.isError
  const stale = snapshot.state === 'stale' || session.stale
  const limited = snapshot.state !== 'confirmed' || snapshot.uncertain || session.partial || exam?.uncertain
  const hasWindows = snapshot.windows.length > 0
  const nextDay = next?.starts_at ? moscowDay(new Date(next.starts_at)) : undefined
  return (
    <div className="grid min-w-0 gap-4">
      <section>
        <SectionHeader title={t('day')} action={<Link className={linkStyle} to={scheduleHref(day)}>{common('homeAllClasses')}</Link>} />
        {waiting ? (
          <SkeletonStatus label={common('homeLoadingClasses')}><Skeleton className="h-9 w-full" /></SkeletonStatus>
        ) : (
          <div className="grid gap-2">
            <div className="flex flex-wrap gap-2">
              {snapshot.lessons.length > 0 && <Badge>{t('classes', { count: snapshot.lessons.length })}</Badge>}
              {snapshot.state === 'confirmed' && !snapshot.lessons.length && !snapshot.uncertain && <span className={muted}>{t('noClasses')}</span>}
              {snapshot.due.length > 0 && <Badge>{t('deadlines', { count: snapshot.due.length })}</Badge>}
              {snapshot.overdue.length > 0 && <Link className={linkStyle} to={taskViewHref('overdue')}>{t('overdue', { count: snapshot.overdue.length })}</Link>}
            </div>
            {(stale || limited || failed) && (
              <details className="max-w-prose rounded-lg border border-border px-3 text-sm" data-schedule-status>
                <summary className="cursor-pointer rounded-sm py-2 font-medium">
                  {t(stale ? 'sourceStale' : 'sourceLimited')}
                </summary>
                <div className={'space-y-1 ' + muted}>
                  {(snapshot.state === 'unconfirmed' || session.partial) && <p>{t('unconfirmed')}</p>}
                  {stale && <p>{t('stale')}</p>}
                  {(snapshot.uncertain || exam?.uncertain) && <p>{t('uncertain')}</p>}
                  {failed && <Button variant="ghost" onClick={() => void Promise.all([lessons.refetch(), coverage.refetch(), upcoming.refetch()])}>{common('retry')}</Button>}
                  <a className={linkStyle} href={universityLinks.schedule}>{common('homeOfficial')}</a>
                </div>
              </details>
            )}
          </div>
        )}
        {next?.starts_at && <Card className="mt-2 grid gap-1" data-winter-cap>
          <span className="flex items-center gap-2"><Icon name="schedule" className="size-4" />
            <Badge tone="brand">{t(snapshot.current ? 'current' : 'next')}</Badge>
          </span>
          <Link className={linkStyle} to={scheduleHref(nextDay)}>{next.subject_name || common('homeClass')}</Link>
          <span className={muted}>{nextDay !== day && moscowDateLabel(new Date(next.starts_at), language) + ' · '}
            {moscowClock(next.starts_at)}{next.ends_at && '–' + moscowClock(next.ends_at)}
            {next.location_label && ' · ' + lessonLocationLabel(next.location_label, language)}
            {campus && ' · ' + campus.name}
          </span>
        </Card>}
      </section>
      {snapshot.agenda.length > 0 && (
        <section>
          <SectionHeader title={t('timeline')} />
          <Card><ol className="divide-y divide-border">
            {snapshot.agenda.map((item, index) => (
              <li className="flex flex-wrap items-baseline gap-x-3" key={item.kind + (item.kind === 'lesson' ? item.lesson.row.id ?? index : item.task.id)}>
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
      <section>
        <SectionHeader title={t('priority')} action={<Link className={linkStyle} to={routes.tasks}>{common('homeAllTasks')}</Link>} />
        {tasks.isPending ? (
          <SkeletonStatus label={common('homeLoadingTasks')}><Skeleton className="h-9 w-full" /></SkeletonStatus>
        ) : (
          <>
            {tasks.isError && <p role="status">{common('homeDeadlineError')}{' '}
              <Button variant="ghost" onClick={() => void tasks.refetch()}>{common('retry')}</Button>
            </p>}
            {taskData && (snapshot.priorities.length ? (
              <Card><ul className="divide-y divide-border">{snapshot.priorities.slice(0, 3).map((task) => (
                <li key={task.id} className="flex flex-wrap items-baseline gap-x-2">
                  <Link className={linkStyle} to={routes.tasks}>{task.title}</Link>
                  {task.due_at && Number.isFinite(Date.parse(task.due_at)) && (
                    <span className={muted}>{moscowDateLabel(new Date(task.due_at), language)}, {moscowClock(task.due_at)}</span>
                  )}
                </li>
              ))}</ul></Card>
            ) : <p className={muted}>{t('noTasks')}</p>)}
          </>
        )}
      </section>
      {(hasWindows || snapshot.breaks.length > 0) && (
        <section aria-label={t(hasWindows ? 'windows' : 'breaks')}>
          <SectionHeader title={t(hasWindows ? 'windows' : 'breaks')} />
          <Card className="space-y-2">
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
            {snapshot.breaks.length > 0 && <div>
              {hasWindows && <h3 className="font-semibold">{t('breaks')}</h3>}
              <ul className={muted}>{snapshot.breaks.map((gap) => (
                <li key={gap.start}>{displayTime(gap.start)}–{displayTime(gap.end)} · {t('minutes', { count: gap.minutes })}{gap.travel && ' · ' + t('travel')}</li>
              ))}</ul>
            </div>}
          </Card>
        </section>
      )}
      <section>
        <SectionHeader title={t('session')} action={<Link className={linkStyle} to={routes.semester}>{t('semester')}</Link>} />
        {session.pending ? <SkeletonStatus label={common('loading')}><Skeleton className="h-9 w-full" /></SkeletonStatus> :
          exam ? <Card className="grid gap-1" data-winter-cap>
            <p className="font-semibold">{exam.row.subject_name || common('homeClass')}</p>
            <p className={muted}>{lessonTypeLabel(exam.row.lesson_type, language)} · {moscowDateLabel(new Date(exam.start), language)}, {displayTime(exam.start)} · {t('days', { count: exam.days })}</p>
            {exam.row.location_label && <p className={muted}>{lessonLocationLabel(exam.row.location_label, language)}</p>}
          </Card> : <p className={muted}>{t('noUpcomingSession')}</p>}
      </section>
    </div>
  )
}

import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { campusCodeForRoom, campusQuery, verifiedCampuses } from '@/entities/campus'
import { scheduleQueries, type ScheduleSelection } from '@/entities/schedule'
import { tasksQuery } from '@/entities/task'
import { readableQueryData } from '@/shared/api/query-errors'
import { routes } from '@/shared/config/routes'
import { useLanguage } from '@/shared/i18n'
import { addCalendarDays } from '@/shared/lib/moscow-date'
import { scheduleHref } from '@/shared/lib/schedule-link'
import { lessonLocationLabel } from '@/shared/lib/schedule-language'
import { smartDay } from '@/shared/lib/smart-day'
import { moscowClock, moscowDateLabel, moscowDay } from '@/shared/lib/student-date'
import { yandexMapsLink } from '@/shared/lib/yandex-maps'
import { universityLinks } from '@/shared/lib/university-links'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { SectionHeader } from '@/shared/ui/page-heading'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { Badge, Card } from '@/shared/ui/surfaces'

const linkStyle = 'inline-flex min-h-11 items-center gap-1 font-semibold text-accent-foreground hover:underline'
const muted = 'text-sm text-muted-foreground'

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
  const waiting = enabled && (lessons.isPending || coverage.isPending)
  const failed = lessons.isError || coverage.isError || upcoming.isError
  const checkTime = Date.parse(next?.synced_at ?? '')
  const confirmed = next && !snapshot.uncertain && (
    next === fallback
      ? Number.isFinite(checkTime) && now - checkTime <= 7 * 86_400_000
      : snapshot.state === 'confirmed'
  )
  const route = campus && confirmed && yandexMapsLink(campus.address, true)
  const nextDay = next?.starts_at ? moscowDay(new Date(next.starts_at)) : undefined
  return (
    <div className="grid min-w-0 gap-4">
      <section>
        <SectionHeader title={t('day')} action={<Link className={linkStyle} to={scheduleHref(day)}>{common('homeAllClasses')}</Link>} />
        {waiting ? (
          <SkeletonStatus label={common('homeLoadingClasses')}><Skeleton className="h-9 w-full" /></SkeletonStatus>
        ) : !next && (
          <div className="grid justify-items-start gap-1">
            <p className={muted} role={failed ? 'status' : undefined}>
              {failed ? common('homeClassRefreshError') :
                snapshot.state === 'confirmed' && !snapshot.uncertain ? t('noClasses') : common('scheduleNoData')}
            </p>
            {(failed || snapshot.state !== 'confirmed') && (
              <a className={linkStyle} href={universityLinks.schedule}>{common('homeOfficial')}</a>
            )}
            {failed && <Button variant="ghost" onClick={() => void Promise.all([lessons.refetch(), coverage.refetch(), upcoming.refetch()])}>{common('retry')}</Button>}
          </div>
        )}
        {next?.starts_at && <Card className="mt-2 grid gap-1" data-winter-cap>
          <span className="flex items-center gap-2"><Icon name="schedule" className="size-4" />
            <Badge tone="brand">{confirmed ? t(snapshot.current ? 'current' : 'next') : common('homeSavedSchedule')}</Badge>
          </span>
          <Link className={linkStyle} to={scheduleHref(nextDay)}>{next.subject_name || common('homeClass')}</Link>
          <span className={muted}>{nextDay !== day && moscowDateLabel(new Date(next.starts_at), language) + ' · '}
            {moscowClock(next.starts_at)}{next.ends_at && '–' + moscowClock(next.ends_at)}
            {next.location_label && ' · ' + lessonLocationLabel(next.location_label, language)}
            {campus && ' · ' + campus.name}
          </span>
          {route && <a className={linkStyle} href={route} target="_blank" rel="noreferrer"><Icon name="navigation" />{common('routeAction')}</a>}
        </Card>}
      </section>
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
    </div>
  )
}

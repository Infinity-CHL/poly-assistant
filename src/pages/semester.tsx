import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { tasksQuery } from '@/entities/task'
import { useAuth } from '@/features/auth'
import { useSemesterSchedule } from '@/features/smart-day'
import { readableQueryData } from '@/shared/api/query-errors'
import { routes } from '@/shared/config/routes'
import { useLanguage } from '@/shared/i18n'
import { lessonTypeLabel } from '@/shared/lib/schedule-language'
import { smartDay, tasksForSubject } from '@/shared/lib/smart-day'
import { moscowClock, moscowDateLabel, moscowDay } from '@/shared/lib/student-date'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { universityLinks } from '@/shared/lib/university-links'
import { Button } from '@/shared/ui/button'
import { PageHeader, SectionHeader } from '@/shared/ui/page-heading'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { Card } from '@/shared/ui/surfaces'

const linkStyle = 'inline-flex min-h-11 items-center font-semibold text-accent-foreground hover:underline'
const muted = 'text-sm text-muted-foreground'

export default function SemesterPage() {
  const { t } = useTranslation('smartDay')
  const { t: common } = useTranslation()
  const { language } = useLanguage()
  const { profile, user } = useAuth()
  const owner = user?.id ?? ''
  const now = useMinuteClock()
  const day = moscowDay(new Date(now))
  const selection = { groupId: profile?.group_id ?? '', subgroupId: profile?.subgroup_id ?? undefined }
  const session = useSemesterSchedule(owner, selection, day, now)
  const tasks = useQuery({ ...tasksQuery(owner), enabled: Boolean(owner) })
  const taskData = readableQueryData(tasks)
  const { upcomingDeadlines } = smartDay({ owner, day, now, tasks: taskData })
  return (
    <div className="grid min-w-0 gap-5 wrap-anywhere">
      <PageHeader title={t('semester')} description={user?.is_anonymous ? common('guestDemoSchedule') : undefined} />
      <section>
        <SectionHeader title={t('session')} />
        <Card className="grid gap-3">
          {session.pending ? <SkeletonStatus label={common('loading')}><Skeleton className="h-16 w-full" /></SkeletonStatus> :
            !session.events.length && <p>{t('sessionUnknown')}</p>}
          {session.partial && <p className={muted}>{t('unconfirmed')}{' '}
            {selection.groupId && <Button variant="ghost" onClick={session.retry}>{common('retry')}</Button>}
          </p>}
          {session.stale && <p className={muted}>{t('stale')}</p>}
          {session.checked && Number.isFinite(Date.parse(session.checked)) && <p className={muted}>
            {t('checked')}{' '}{moscowDateLabel(new Date(session.checked), language)}, {moscowClock(session.checked)}
          </p>}
          <a className={linkStyle} href={universityLinks.schedule + 'session'}>{common('homeOfficial')}</a>
        </Card>
        {session.events.length > 0 && <p className={muted + ' my-3'}>{t('subjectNote')}</p>}
        <ul className="grid gap-3">
          {session.events.map(({ row, start, days, uncertain }, index) => {
            const subject = row.subject_name
            const related = subject && taskData ? tasksForSubject(taskData, owner, subject) : undefined
            return <li key={row.id ?? index}><Card className="grid gap-2">
              <h3 className="font-semibold">{subject || common('homeClass')}</h3>
              <p>{lessonTypeLabel(row.lesson_type, language)} · {moscowDateLabel(new Date(start), language)}, {moscowClock(new Date(start).toISOString())}</p>
              <p className={muted}>{t('days', { count: days })}{uncertain && ' · ' + t('uncertain')}</p>
              {related && (related.length ? <>
                <p>{t('progress', { done: related.filter((task) => task.status === 'completed').length, total: related.length })}</p>
                <ul className={muted}>{related.map((task) => <li key={task.id}>{task.title}</li>)}</ul>
              </> : <p className={muted}>{t('noSubjectTasks')}</p>)}
              {subject && <div className="flex flex-wrap gap-x-4">
                <Link className={linkStyle} to={routes.assistant} state={{ studyQuestion: t('prepareQuestion', { subject }), studyOwner: owner }}>{t('prepareWithPoly')}</Link>
                <Link className={linkStyle} to={routes.tasks} state={{ prepTaskTitle: t('prepareTitle') + ' — ' + subject, studyOwner: owner }}>{t('addPrepTask')}</Link>
              </div>}
            </Card></li>
          })}
        </ul>
      </section>
      <section>
        <SectionHeader title={t('upcoming')} action={<Link className={linkStyle} to={routes.tasks}>{common('homeAllTasks')}</Link>} />
        <Card>
          {tasks.isPending ? <SkeletonStatus label={common('homeLoadingTasks')}><Skeleton className="h-11 w-full" /></SkeletonStatus> :
            tasks.isError ? <p>{common('homeDeadlineError')}{' '}<Button variant="ghost" onClick={() => void tasks.refetch()}>{common('retry')}</Button></p> : null}
          {taskData && (upcomingDeadlines.length ? <ul>{upcomingDeadlines.slice(0, 5).map((task) => (
            <li className="py-2" key={task.id}>
              {task.title}{' · '}{moscowDateLabel(new Date(task.due_at), language)}, {moscowClock(task.due_at)}
            </li>
          ))}</ul> : <p>{common('homeNoDeadlines')}</p>)}
        </Card>
      </section>
    </div>
  )
}

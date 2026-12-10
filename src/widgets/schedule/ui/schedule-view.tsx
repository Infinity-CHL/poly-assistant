import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import {
  isAccessError,
  queryErrorMessage,
  readableQueryData,
} from '@/shared/api/query-errors'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { campusQuery, verifiedCampuses } from '@/entities/campus'
import {
  scheduleQueries,
  type ScheduleEntry,
  type ScheduleSelection,
} from '@/entities/schedule'
import {
  addCalendarDays,
  isoWeekday,
  moscowInstant,
} from '@/shared/lib/moscow-date'
import {
  moscowClock,
  moscowDateLabel,
  moscowDay,
} from '@/shared/lib/student-date'
import { universityLinks } from '@/shared/lib/university-links'
import { Button, IconButton } from '@/shared/ui/button'
import { StudyCalendar } from '@/features/study-calendar'
import { Icon } from '@/shared/ui/icon'
import { Card } from '@/shared/ui/surfaces'
import { cn } from '@/shared/lib/utils'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { EmptyState, ErrorState } from '@/shared/ui/states'
import { scheduleAvailability } from '../model/availability'
import { summarizeCoverage } from '../model/coverage'
import { LessonCard, LessonDetails } from './lesson-card'
import { lessonGaps, lessonTiming } from '../model/lesson-timing'

const shortDateFormat = (locale: string) => new Intl.DateTimeFormat(locale, {
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/Moscow',
})
const syncDateFormat = (locale: string) =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Moscow',
  })
const display = (day: string) => new Date(moscowInstant(day))
type Mode = 'day' | 'week' | 'exams'
const modes = { day: 'scheduleDay', week: 'scheduleWeek', exams: 'scheduleExams' } as const
const scheduleLink =
  'inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-md text-xs font-semibold text-accent-foreground underline underline-offset-4'

function LessonGroups({
  lessons,
  headingDate,
  now,
  nearest,
}: {
  lessons: ScheduleEntry[]
  headingDate?: string
  now: number
  nearest?: string | null
}) {
  const { t } = useTranslation()
  const { language } = useLanguage()
  const [detail, setDetail] = useState<{
    lesson: ScheduleEntry
    open: boolean
  }>()
  const campuses = useQuery(campusQuery)
  const names = campuses.data?.buildings.length
    ? campuses.data.buildings
    : verifiedCampuses
  const rooms = campuses.data?.rooms ?? []
  const subgroupIds = [
    ...new Set(lessons.flatMap((lesson) => lesson.subgroup_ids ?? [])),
  ].sort()
  const subgroups = useQuery({
    ...scheduleQueries.subgroupNames(subgroupIds),
    enabled: subgroupIds.length > 0,
  })
  const subgroupNames = new Map(
    subgroups.data?.map((group) => [group.id, group.code]),
  )
  const displayedGaps = new Set<number>()
  const byDay = new Map<string, ScheduleEntry[]>()
  for (const lesson of lessons) {
    const day = lesson.starts_at ? moscowDay(new Date(lesson.starts_at)) : ''
    const entries = byDay.get(day)
    if (entries) entries.push(lesson)
    else byDay.set(day, [lesson])
  }
  const gaps = new Map(
    headingDate
      ? lessonGaps(lessons).map(({ start, end }) => [
          Date.parse(end),
          { start, end },
        ])
      : [],
  )
  return (
    <div className="motion-reveal grid gap-3">
      {[...byDay].map(([day, entries]) => (
        <section key={day} className="grid gap-2">
          {day !== headingDate && (
            <h2 className="text-h3 font-semibold first-letter:uppercase">
              {day ? moscowDateLabel(display(day), language) : t('dateMissing')}
            </h2>
          )}
          <ul className="grid gap-2">
            {entries.map((lesson, index) => {
              const start = Date.parse(lesson.starts_at ?? '')
              const gap =
                lesson.status === 'scheduled' && !displayedGaps.has(start)
                  ? gaps.get(start)
                  : undefined
              if (gap) displayedGaps.add(start)
              return (
                <li key={lesson.id ?? index}>
                  {gap && (
                    <p className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md bg-muted px-3 py-1.5 text-xs text-muted-foreground">
                      <Icon name="history" className="size-4 shrink-0" />
                      <span className="font-medium">{t('freePeriod')}</span>
                      <span className="tabular-nums">
                        {moscowClock(gap.start)}–{moscowClock(gap.end)}
                      </span>
                      <span>
                        {Math.round(
                          (Date.parse(gap.end) - Date.parse(gap.start)) /
                            60_000,
                        )}{' '}
                        {t('minutesShort')}
                      </span>
                    </p>
                  )}
                  <LessonCard
                    lesson={lesson}
                    campuses={names}
                    rooms={rooms}
                    subgroupNames={subgroupNames}
                    timing={lessonTiming(
                      lesson,
                      now,
                      Boolean(lesson.id && nearest === lesson.id),
                    )}
                    onOpen={() => setDetail({ lesson, open: true })}
                  />
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {detail && (
        <LessonDetails
          key={detail.lesson.id ?? detail.lesson.starts_at}
          lesson={detail.lesson}
          campuses={names}
          rooms={rooms}
          subgroupNames={subgroupNames}
          open={detail.open}
          onClose={() => setDetail({ ...detail, open: false })}
        />
      )}
    </div>
  )
}

export function ScheduleView({
  viewerId,
  selection,
  initialDate,
}: {
  viewerId: string
  selection: ScheduleSelection
  initialDate?: string
}) {
  const { t } = useTranslation()
  const { language, locale } = useLanguage()
  const shortDate = shortDateFormat(locale)
  const weekdays = language === 'en' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
  const syncDate = syncDateFormat(locale)
  const now = useMinuteClock()
  const today = moscowDay(new Date(now))
  const [date, setDate] = useState(initialDate ?? today)
  const [mode, setMode] = useState<Mode>('day')
  const next = useQuery({
    ...scheduleQueries.next(viewerId, selection),
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
  const monday = addCalendarDays(date, 1 - isoWeekday(date))
  const start = mode === 'week' ? monday : date
  const end = addCalendarDays(start, mode === 'week' ? 7 : 1)
  const examScope = useQuery({
    ...scheduleQueries.lastSync(viewerId, selection.groupId, 'session'),
    enabled: mode === 'exams',
  })
  const examData = readableQueryData(examScope)
  const examStart = examData?.period_start
  const examEnd = examData?.period_end
  const range =
    mode === 'exams'
      ? scheduleQueries.session(
          viewerId,
          selection,
          examStart ?? start,
          examEnd ?? end,
        )
      : scheduleQueries.week(viewerId, selection, date)
  const lessons = useQuery({
    ...range,
    enabled: mode !== 'exams' || Boolean(examStart && examEnd),
  })
  const coverage = useQuery({
    ...scheduleQueries.coverageRange(viewerId, selection.groupId, start, end),
    enabled: mode !== 'exams',
  })
  const errors =
    mode === 'exams'
      ? [examScope.error, lessons.error]
      : [coverage.error, lessons.error]
  const failure = errors.find(isAccessError) ?? errors.find(Boolean)
  const denied = isAccessError(failure)
  const summary = summarizeCoverage(
    denied ? [] : (coverage.data ?? []),
    start,
    end,
  )
  const cachedRows = denied ? [] : (lessons.data ?? [])
  const rowDay = (lesson: ScheduleEntry) =>
    lesson.starts_at ? moscowDay(new Date(lesson.starts_at)) : null
  const rows =
    mode === 'day'
      ? cachedRows.filter((lesson) => rowDay(lesson) === date)
      : cachedRows
  const studyDays = new Map<string, 'lesson' | 'exam'>()
  if (mode !== 'exams') {
    for (const lesson of cachedRows) {
      const day = rowDay(lesson)
      if (!day || lesson.status !== 'scheduled') continue
      if (lesson.in_session || !studyDays.has(day))
        studyDays.set(day, lesson.in_session ? 'exam' : 'lesson')
    }
  }
  const sunday = addCalendarDays(monday, 6)
  const showSunday = studyDays.has(sunday)
  const visibleWeekdays = showSunday ? weekdays : weekdays.slice(0, -1)
  const syncedAt = denied
    ? undefined
    : mode === 'exams'
      ? examData?.last_synced_at
      : summary.oldestSync
  const changedAt = denied
    ? undefined
    : mode === 'exams'
      ? examData?.last_changed_at
      : summary.latestChange
  const hasCoverage = mode === 'exams' ? Boolean(examData) : summary.complete
  const stale =
    (mode === 'exams' && Boolean(examEnd && examEnd <= today)) ||
    (!!syncedAt &&
      scheduleAvailability({
        pending: false,
        failed: false,
        syncedAt,
        entries: rows.length,
        now,
      }) === 'stale')
  const loading =
    mode === 'exams'
      ? examScope.isPending || Boolean(examData && lessons.isPending)
      : lessons.isPending || coverage.isPending
  const failed =
    mode === 'exams'
      ? examScope.isError || lessons.isError
      : lessons.isError || coverage.isError

  const period =
    mode === 'exams'
      ? examStart && examEnd
        ? shortDate.formatRange(
            display(examStart),
            display(addCalendarDays(examEnd, -1)),
          )
        : t('examSession')
      : mode === 'week'
        ? shortDate.formatRange(
            display(start),
            display(showSunday ? sunday : addCalendarDays(sunday, -1)),
          )
        : moscowDateLabel(display(date), language)

  return (
    <div className="grid max-w-[54rem] gap-3">
      <h1 className="text-h1 font-semibold tracking-tight wrap-anywhere first-letter:uppercase">
        {period}
      </h1>
      <div
        role="group"
        aria-label={t('scheduleMode')}
        className="flex flex-wrap gap-2"
      >
        {(Object.entries(modes) as [Mode, (typeof modes)[Mode]][]).map(([key, label]) => (
          <Button
            key={key}
            variant={mode === key ? 'secondary' : 'ghost'}
            className="px-3"
            aria-pressed={mode === key}
            onClick={() => setMode(key)}
          >
            {t(label)}
          </Button>
        ))}
      </div>
      {mode !== 'exams' && (
        <div
          data-winter-cap
          className="grid gap-1 rounded-xl border border-border bg-surface p-1 sm:px-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-1">
            <div className="flex items-center">
              <IconButton
                aria-label={
                  mode === 'week' ? t('previousWeek') : t('previousDay')
                }
                onClick={() =>
                  setDate(addCalendarDays(date, mode === 'week' ? -7 : -1))
                }
              >
                <Icon name="left" />
              </IconButton>
              <IconButton
                aria-label={
                  mode === 'week' ? t('nextWeek') : t('nextDay')
                }
                onClick={() =>
                  setDate(addCalendarDays(date, mode === 'week' ? 7 : 1))
                }
              >
                <Icon name="right" />
              </IconButton>
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                className="px-2"
                onClick={() => {
                  setDate(today)
                  setMode('day')
                }}
              >
                {t('today')}
              </Button>
              <StudyCalendar
                owner={viewerId}
                selection={selection}
                today={today}
                value={date}
                onChange={setDate}
                compact
              />
            </div>
          </div>
          <div
            role="group"
            aria-label={t('weekdays')}
            className={cn(
              'grid gap-0.5',
              showSunday ? 'grid-cols-7' : 'grid-cols-6',
            )}
          >
            {visibleWeekdays.map((weekday, index) => {
              const day = addCalendarDays(monday, index)
              const marker = studyDays.get(day)
              return (
                <Button
                  key={weekday}
                  variant={day === date ? 'secondary' : 'ghost'}
                  aria-label={
                    weekday +
                    ' ' +
                    shortDate.format(display(day)) +
                    (marker === 'exam'
                      ? t('scheduleMarkerExam')
                      : marker
                        ? t('scheduleMarkerClasses')
                        : '')
                  }
                  className={cn(
                    'min-w-0 flex-col gap-0 px-0 py-1 text-xs',
                    day === today &&
                      day !== date &&
                      'border border-control-border text-schedule-foreground',
                  )}
                  aria-pressed={day === date}
                  aria-current={day === today ? 'date' : undefined}
                  onClick={() => {
                    setDate(day)
                    setMode('day')
                  }}
                >
                  <span>{weekday}</span>{' '}
                  <span className="font-semibold tabular-nums">
                    {Number(day.slice(-2))}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 size-1.5 rounded-full',
                      marker === 'exam'
                        ? 'bg-warning'
                        : marker && 'bg-schedule-foreground',
                    )}
                  />
                </Button>
              )
            })}
          </div>
        </div>
      )}
      {failed && (
        <ErrorState
          message={queryErrorMessage(
            failure,
            t('homeClassRefreshError'),
            rows.length > 0,
            language,
          )}
          retry={() => {
            if (mode === 'exams') {
              void examScope.refetch()
              if (examStart) void lessons.refetch()
            } else void Promise.all([coverage.refetch(), lessons.refetch()])
          }}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg bg-surface px-2.5 py-1.5">
        <p
          role="status"
          aria-label={t('scheduleStatus')}
          className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs"
        >
          <span
            className={cn(
              'inline-flex items-center gap-1 font-semibold',
              stale
                ? 'text-warning'
                : syncedAt && !failed && 'text-schedule-foreground',
            )}
          >
            <Icon name="history" className="size-4 shrink-0" />
            {stale
              ? t('scheduleStale')
              : failed
                ? syncedAt || rows.length
                  ? t('scheduleSaved')
                  : t('scheduleUnavailable')
                : loading
                  ? t('scheduleLoading')
                  : !hasCoverage
                    ? syncedAt || rows.length
                      ? t('schedulePartial')
                      : t('scheduleNoData')
                    : syncedAt
                      ? t('scheduleCurrent')
                      : t('scheduleUnknownCheck')}
          </span>
          {changedAt && (
            <span className="text-muted-foreground">
              {language === 'en' ? 'Schedule changed' : 'Расписание изменилось'}{' '}
              <time dateTime={changedAt}>
                {syncDate.format(new Date(changedAt))}
              </time>
            </span>
          )}
          {syncedAt && (
            <span className="text-muted-foreground">
              {language === 'en' ? 'Checked' : 'Проверено'}{' '}
              <time dateTime={syncedAt}>
                {syncDate.format(new Date(syncedAt))}
              </time>
            </span>
          )}
        </p>
        <a
          className={scheduleLink}
          href={
            mode === 'exams'
              ? universityLinks.schedule + 'session'
              : universityLinks.schedule
          }
        >
          {t('homeOfficial')}{' '}
          <Icon name="external" className="size-4 shrink-0" />
        </a>
      </div>
      {loading && !failed && lessons.data === undefined && (
        <SkeletonStatus label={t('homeLoadingClasses')} className="grid gap-4">
          {(mode === 'day' ? [0] : [0, 1]).map((day) => (
            <div key={day} className="grid gap-2">
              {mode !== 'day' && <Skeleton className="h-6 w-36" />}
              {(mode === 'day' ? [0, 1, 2] : [0, 1]).map((lesson) => (
                <Card
                  key={lesson}
                  className="grid gap-2 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-4"
                >
                  <Skeleton className="h-5 w-24" />
                  <div className="grid min-w-0 gap-2">
                    <Skeleton className="h-6 w-3/4" />
                    <Skeleton className="h-6 w-24 rounded-full" />
                    <Skeleton className="h-5 w-36" />
                  </div>
                </Card>
              ))}
            </div>
          ))}
        </SkeletonStatus>
      )}
      {rows.length > 0 && (
        <LessonGroups
          lessons={rows}
          headingDate={mode === 'day' ? date : undefined}
          now={now}
          nearest={readableQueryData(next)?.id}
        />
      )}
      {!loading && !failed && !rows.length && (
        <EmptyState
          icon="schedule"
          title={
            hasCoverage
              ? t('scheduleEmpty')
              : t('scheduleNotLoaded')
          }
          description={
            hasCoverage
              ? t('scheduleOtherDay')
              : t('scheduleUniversityHint')
          }
        />
      )}
    </div>
  )
}

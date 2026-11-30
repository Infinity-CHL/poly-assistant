import { isAccessError, queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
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
import { moscowDateLabel, moscowDay } from '@/shared/lib/student-date'
import { universityLinks } from '@/shared/lib/university-links'
import { Button, IconButton } from '@/shared/ui/button'
import { Input } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { Card } from '@/shared/ui/surfaces'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { EmptyState, ErrorState } from '@/shared/ui/states'
import { scheduleAvailability } from '../model/availability'
import { summarizeCoverage } from '../model/coverage'
import { LessonCard } from './lesson-card'

const shortDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/Moscow',
})
const syncDate = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Moscow',
})
const display = (day: string) => new Date(moscowInstant(day))
type Mode = 'day' | 'week' | 'exams'
const modes: Record<Mode, string> = {
  day: 'День',
  week: 'Неделя',
  exams: 'Экзамены',
}
const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
const scheduleLink =
  'inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-accent-foreground underline underline-offset-4'

function LessonGroups({
  lessons,
  headingDate,
}: {
  lessons: ScheduleEntry[]
  headingDate?: string
}) {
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
  const byDay = new Map<string, ScheduleEntry[]>()
  for (const lesson of lessons) {
    const day = lesson.starts_at ? moscowDay(new Date(lesson.starts_at)) : ''
    const entries = byDay.get(day)
    if (entries) entries.push(lesson)
    else byDay.set(day, [lesson])
  }
  return (
    <div className="motion-reveal grid gap-4">
      {[...byDay].map(([day, entries]) => (
        <section key={day} className="grid gap-2">
          {day !== headingDate && (
            <h2 className="text-h3 font-semibold first-letter:uppercase">
              {day ? moscowDateLabel(display(day)) : 'Дата не указана'}
            </h2>
          )}
          <ul className="grid gap-2">
            {entries.map((lesson, index) => (
              <li key={lesson.id ?? index}>
                <LessonCard
                  lesson={lesson}
                  campuses={names}
                  rooms={rooms}
                  subgroupNames={subgroupNames}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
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
  const now = useMinuteClock()
  const today = moscowDay(new Date(now))
  const [date, setDate] = useState(initialDate ?? today)
  const [mode, setMode] = useState<Mode>('day')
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
      : mode === 'week'
        ? scheduleQueries.week(viewerId, selection, date)
        : scheduleQueries.day(viewerId, selection, date)
  const lessons = useQuery({
    ...range,
    enabled: mode !== 'exams' || Boolean(examStart && examEnd),
  })
  const coverage = useQuery({
    ...scheduleQueries.coverageRange(viewerId, selection.groupId, start, end),
    enabled: mode !== 'exams',
  })
  const errors = mode === 'exams' ? [examScope.error, lessons.error] : [coverage.error, lessons.error]
  const failure = errors.find(isAccessError) ?? errors.find(Boolean)
  const denied = isAccessError(failure)
  const summary = summarizeCoverage(denied ? [] : (coverage.data ?? []), start, end)
  const rows = denied ? [] : (lessons.data ?? [])
  const syncedAt =
    denied ? undefined : mode === 'exams' ? examData?.last_synced_at : summary.oldestSync
  const hasCoverage =
    mode === 'exams' ? Boolean(examData) : summary.complete
  const stale =
    !!syncedAt &&
    scheduleAvailability({
      pending: false,
      failed: false,
      syncedAt,
      entries: rows.length,
      now,
    }) === 'stale'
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
        : 'Экзаменационная сессия'
      : mode === 'week'
        ? shortDate.formatRange(
            display(start),
            display(addCalendarDays(end, -1)),
          )
        : moscowDateLabel(display(date))

  return (
    <div className="grid max-w-[54rem] gap-4">
      <h1 className="text-h1 font-semibold tracking-tight wrap-anywhere first-letter:uppercase">
        {period}
      </h1>
      <div
        role="group"
        aria-label="Режим расписания"
        className="flex flex-wrap gap-2"
      >
        {(Object.entries(modes) as [Mode, string][]).map(([key, label]) => (
          <Button
            key={key}
            variant={mode === key ? 'secondary' : 'ghost'}
            aria-pressed={mode === key}
            onClick={() => setMode(key)}
          >
            {label}
          </Button>
        ))}
      </div>
      {mode !== 'exams' && (
        <Card className="grid gap-3 px-2 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center">
              <IconButton
                aria-label="Предыдущая неделя"
                onClick={() => setDate(addCalendarDays(date, -7))}
              >
                <Icon name="left" />
              </IconButton>
              {mode === 'day' && (
                <span className="text-sm font-semibold tabular-nums">
                  {shortDate.formatRange(
                    display(monday),
                    display(addCalendarDays(monday, 6)),
                  )}
                </span>
              )}
              <IconButton
                aria-label="Следующая неделя"
                onClick={() => setDate(addCalendarDays(date, 7))}
              >
                <Icon name="right" />
              </IconButton>
            </div>
            <label className="flex min-w-0 items-center gap-2">
              <span className="sr-only">Выбрать дату</span>
              <Input
                className="w-auto max-w-full"
                type="date"
                value={date}
                onChange={(event) => {
                  if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value))
                    setDate(event.target.value)
                }}
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-1">
            <Button
              variant="ghost"
              onClick={() => {
                setDate(today)
                setMode('day')
              }}
            >
              Сегодня
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setDate(addCalendarDays(today, 1))
                setMode('day')
              }}
            >
              Завтра
            </Button>
          </div>
          <div
            role="group"
            aria-label="Дни недели"
            className="grid grid-cols-5 gap-1 min-[390px]:grid-cols-7"
          >
            {weekdays.map((weekday, index) => {
              const day = addCalendarDays(monday, index)
              return (
                <Button
                  key={weekday}
                  variant={day === date ? 'secondary' : 'ghost'}
                  className="min-w-11 flex-col gap-0 px-0 text-xs"
                  aria-pressed={day === date}
                  aria-current={day === today ? 'date' : undefined}
                  onClick={() => {
                    setDate(day)
                    setMode('day')
                  }}
                >
                  <span>{weekday}</span>
                  <span>{Number(day.slice(-2))}</span>
                  <span className="sr-only">
                    {moscowDateLabel(display(day))}
                  </span>
                </Button>
              )
            })}
          </div>
        </Card>
      )}
      {failed && (
        <ErrorState
          message={queryErrorMessage(failure, 'Не удалось обновить расписание.', rows.length > 0)}
          retry={() => {
            if (mode === 'exams') {
              void examScope.refetch()
              if (examStart) void lessons.refetch()
            } else void Promise.all([coverage.refetch(), lessons.refetch()])
          }}
        />
      )}
      {syncedAt && (
        <p
          role="status"
          className={
            'motion-notice rounded-md px-3 py-2 text-sm ' +
            (stale
              ? 'bg-warning-surface text-warning'
              : 'bg-info-surface text-info')
          }
        >
          {stale ? 'Данные могли измениться. ' : ''}Обновлено{' '}
          <time dateTime={syncedAt}>{syncDate.format(new Date(syncedAt))}</time>
          {!hasCoverage && rows.length > 0 ? ' · Период покрыт частично' : ''}
        </p>
      )}
      {loading && !failed && lessons.data === undefined && (
        <SkeletonStatus label="Загружаем расписание…" className="grid gap-4">
          {!syncedAt && <Skeleton className="h-9 rounded-md" />}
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
        />
      )}
      {!loading && !failed && !rows.length && (
        <EmptyState
          icon="schedule"
          title={
            hasCoverage
              ? 'На этот период занятий нет'
              : 'Расписание на этот период не загружено'
          }
          description={
            hasCoverage
              ? 'Выбери другую дату.'
              : 'Проверь расписание группы на сайте университета.'
          }
        />
      )}
      <a
        className={scheduleLink}
        href={
          mode === 'exams'
            ? universityLinks.schedule + 'session'
            : universityLinks.schedule
        }
      >
        Официальное расписание <Icon name="external" className="size-4" />
      </a>
    </div>
  )
}

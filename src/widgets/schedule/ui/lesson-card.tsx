import { lessonLocationLabel, lessonTypeLabel } from '@/shared/lib/schedule-language'
import { lessonSubgroupNumbers } from '@/shared/lib/schedule-subgroups'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import { useState } from 'react'
import { Link } from 'react-router'
import { lessonPeriodLabels, type ScheduleEntry } from '@/entities/schedule'
import { campusCodeForRoom, type Campus } from '@/entities/campus'
import { routes } from '@/shared/config/routes'
import { moscowClock, moscowDateLabel } from '@/shared/lib/student-date'
import { yandexMapsLink } from '@/shared/lib/yandex-maps'
import { cn } from '@/shared/lib/utils'
import { AdaptivePanel } from '@/shared/ui/adaptive-panel'
import { Button, IconButton } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { Badge } from '@/shared/ui/surfaces'

type Room = { id: string; building_id: string; code: string }
type LessonProps = {
  lesson: ScheduleEntry
  campuses: readonly Campus[]
  rooms: Room[]
  subgroupNames: Map<string, string>
}

function details({ lesson, campuses, rooms, subgroupNames }: LessonProps, language: 'ru' | 'en') {
  const teachers = Array.isArray(lesson.teachers)
    ? lesson.teachers.flatMap((item) =>
        item &&
        typeof item === 'object' &&
        !Array.isArray(item) &&
        typeof item.name === 'string'
          ? [item.name]
          : [],
      )
    : []
  const places = Array.isArray(lesson.locations)
    ? lesson.locations.flatMap((item) =>
        item &&
        typeof item === 'object' &&
        !Array.isArray(item) &&
        typeof item.label === 'string'
          ? [
              {
                label: item.label,
                roomId: typeof item.roomId === 'string' ? item.roomId : null,
              },
            ]
          : [],
      )
    : []
  const labels = places.length
    ? places
    : lesson.location_label
      ? [{ label: lesson.location_label, roomId: lesson.room_id }]
      : []
  const locations = labels.map(({ label, roomId }) => {
    const room = rooms.find((item) => item.id === roomId)
    const campus = campuses.find((item) =>
      room
        ? item.id === room.building_id
        : item.code === campusCodeForRoom(label),
    )
    return {
      label: room?.code ?? lessonLocationLabel(label, language) ?? label,
      campus,
      route: campus && yandexMapsLink(campus.address, true),
    }
  })
  return {
    teacher: [...new Set(teachers)].join(', ') || lesson.teacher_name,
    periods: lessonPeriodLabels(lesson.source_periods, lesson.starts_at, language),
    locations,
    subgroups: lesson.audience === 'unknown'
      ? lessonSubgroupNumbers(lesson)
      : lesson.subgroup_ids?.flatMap((id) => subgroupNames.get(id) ?? []) ?? [],
  }
}

function LessonTime({ lesson }: { lesson: ScheduleEntry }) {
  const { t } = useTranslation('releaseUi')
  return (
    <span className="min-w-0 text-sm font-semibold text-schedule-foreground tabular-nums">
      {lesson.starts_at ? (
        <time dateTime={lesson.starts_at}>{moscowClock(lesson.starts_at)}</time>
      ) : (
        t('lessonTimeUnavailable')
      )}
      {lesson.ends_at && (
        <>
          {' '}
          – <time dateTime={lesson.ends_at}>{moscowClock(lesson.ends_at)}</time>
        </>
      )}
    </span>
  )
}

export function LessonCard({
  timing,
  onOpen,
  ...props
}: LessonProps & {
  timing?: 'Сейчас' | 'Ближайшее'
  onOpen: () => void
}) {
  const { t } = useTranslation('releaseUi')
  const { language } = useLanguage()
  const { lesson } = props
  const { teacher, locations, subgroups, periods } = details(props, language)
  const type = lesson.lesson_type?.toLocaleLowerCase('ru') ?? ''
  const color =
    lesson.status === 'cancelled'
      ? 'border-s-destructive'
      : lesson.in_session
        ? 'border-s-warning'
        : /лаб/.test(type)
          ? 'border-s-tasks-foreground'
          : /практ|семин/.test(type)
            ? 'border-s-success'
            : 'border-s-schedule-foreground'
  return (
    <Button
      appearance="content"
      aria-haspopup="dialog"
      onClick={onOpen}
      className={cn(
        'grid w-full min-w-0 gap-1 rounded-lg border border-border border-s-4 bg-surface px-3 py-2 text-left hover:bg-muted',
        color,
        timing && 'border-y-control-border border-e-control-border bg-accent',
      )}
    >
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <LessonTime lesson={lesson} />
        {lesson.lesson_type && (
          <span className="text-xs font-medium text-muted-foreground">
            {lessonTypeLabel(lesson.lesson_type, language)}
          </span>
        )}
        {timing && (
          <Badge tone={timing === 'Сейчас' ? 'success' : 'brand'}>
            {t(timing === 'Сейчас' ? 'lessonNow' : 'lessonNext')}
          </Badge>
        )}
        {lesson.status === 'cancelled' && (
          <Badge tone="destructive">{t('lessonCancelled')}</Badge>
        )}
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 font-semibold leading-snug wrap-anywhere">
          {lesson.subject_name ?? t('lesson')}
        </span>
        <Icon name="right" className="size-4 text-muted-foreground" />
      </span>
      {(teacher || locations.length > 0) && (
        <span className="text-sm text-muted-foreground wrap-anywhere">
          {[
            teacher,
            ...locations.map(({ label, campus }) =>
              [label, campus?.name].filter(Boolean).join(' · '),
            ),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
      {periods.length > 0 && (
        <span className="text-xs text-muted-foreground wrap-anywhere">
          <span className="sr-only">{t('lessonPeriod')}{' '}</span>
          {periods.join(' · ')}
        </span>
      )}
      {subgroups.length > 0 && (
        <span className="text-xs font-medium text-muted-foreground wrap-anywhere">
          {t(lesson.audience === 'unknown' ? 'lessonSubgroupSource' : 'lessonSubgroups')}{' '}{subgroups.join(', ')}
        </span>
      )}
    </Button>
  )
}

export function LessonDetails({
  open,
  onClose,
  ...props
}: LessonProps & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation('releaseUi')
  const { language, locale } = useLanguage()
  const [notice, setNotice] = useState<'copied' | 'copyError' | ''>('')
  const { lesson } = props
  const { teacher, locations, subgroups, periods } = details(props, language)
  const minutes = Math.round(
    (Date.parse(lesson.ends_at ?? '') - Date.parse(lesson.starts_at ?? '')) /
      60_000,
  )
  const source =
    lesson.source_url &&
    /^https:\/\/rasp\.dmami\.ru(?:\/|$)/.test(lesson.source_url)
      ? lesson.source_url
      : null
  return (
    <AdaptivePanel
      open={open}
      onClose={onClose}
      title={lesson.subject_name ?? t('lesson')}
    >
      <div className="mt-2 grid gap-3 text-sm wrap-anywhere">
        <div className="flex flex-wrap items-center gap-2">
          {lesson.lesson_type && (
            <Badge tone="info">{lessonTypeLabel(lesson.lesson_type, language)}</Badge>
          )}
          {lesson.status === 'cancelled' && (
            <Badge tone="destructive">{t('lessonCancelled')}</Badge>
          )}
          {lesson.starts_at && (
            <span className="first-letter:uppercase">
              {moscowDateLabel(new Date(lesson.starts_at), language)}
            </span>
          )}
          <LessonTime lesson={lesson} />
          {minutes > 0 && (
            <span className="text-muted-foreground">{new Intl.NumberFormat(locale).format(minutes)} {t('lessonMinutes')}</span>
          )}
        </div>
        {teacher && <p>{teacher}</p>}
        {periods.length > 0 && (
          <dl>
            <dt className="text-muted-foreground">{t('lessonPeriod')}</dt>
            {periods.map((period) => (
              <dd key={period} className="font-medium">
                {period}
              </dd>
            ))}
          </dl>
        )}
        {locations.length > 0 && (
          <ul className="grid gap-2">
            {locations.map(({ label, campus, route }, index) => (
              <li
                key={label + index}
                className="rounded-lg border border-border p-2"
              >
                {campus ? (
                  <>
                    <Link
                      className="font-semibold text-accent-foreground underline"
                      to={
                        routes.navigation +
                        '?campus=' +
                        encodeURIComponent(campus.code)
                      }
                    >
                      {campus.name}
                    </Link>
                    <p>
                      {label} · {campus.address}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {route && <a
                        className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent-foreground underline"
                        href={route}
                      >
                        <Icon name="navigation" /> {t('lessonDirections')}
                      </a>}
                      <IconButton
                        aria-label={t('lessonCopyAddress') + ': ' + campus.address}
                        onClick={() => {
                          if (!navigator.clipboard) {
                            setNotice('copyError')
                            return
                          }
                          void navigator.clipboard
                            .writeText(campus.address)
                            .then(
                              () => setNotice('copied'),
                              () => setNotice('copyError'),
                            )
                        }}
                      >
                        <Icon name="copy" />
                      </IconButton>
                    </div>
                  </>
                ) : (
                  label
                )}
              </li>
            ))}
          </ul>
        )}
        {subgroups.length > 0 && <p>{t(lesson.audience === 'unknown' ? 'lessonSubgroupSource' : 'lessonSubgroups')}: {subgroups.join(', ')}</p>}
        {lesson.audience === 'unknown' && subgroups.length === 0 && (
          <p className="text-muted-foreground">
            {t('lessonSubgroupsUnavailable')}
          </p>
        )}
        {notice && <p role="status">{t(notice === 'copied' ? 'lessonCopied' : 'lessonCopyFailed')}</p>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {source && (
            <a
              className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent-foreground underline"
              href={source}
            >
              {t('lessonSource')} <Icon name="external" />
            </a>
          )}
          <Button className="ml-auto" variant="secondary" onClick={onClose}>
            {t('lessonBack')}
          </Button>
        </div>
      </div>
    </AdaptivePanel>
  )
}

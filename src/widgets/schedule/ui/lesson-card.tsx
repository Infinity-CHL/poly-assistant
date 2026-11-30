import { Link } from 'react-router'
import type { ScheduleEntry } from '@/entities/schedule'
import {
  campusCodeForRoom,
  campusLocation,
  type Campus,
} from '@/entities/campus'
import { routes } from '@/shared/config/routes'
import { moscowClock } from '@/shared/lib/student-date'
import { Icon } from '@/shared/ui/icon'
import { Badge, Card } from '@/shared/ui/surfaces'

type Room = { id: string; building_id: string; code: string }

export function LessonCard({
  lesson,
  campuses,
  rooms,
  subgroupNames,
}: {
  lesson: ScheduleEntry
  campuses: readonly Campus[]
  rooms: Room[]
  subgroupNames: Map<string, string>
}) {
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
  const subgroups =
    lesson.subgroup_ids?.flatMap((id) => subgroupNames.get(id) ?? []) ?? []
  return (
    <Card className="grid gap-2 sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-4">
      <p className="text-sm font-semibold text-schedule-foreground tabular-nums">
        {lesson.starts_at ? (
          <time dateTime={lesson.starts_at}>
            {moscowClock(lesson.starts_at)}
          </time>
        ) : (
          'Время не указано'
        )}
        {lesson.ends_at && (
          <>
            {' '}
            –{' '}
            <time dateTime={lesson.ends_at}>{moscowClock(lesson.ends_at)}</time>
          </>
        )}
      </p>
      <div className="min-w-0 space-y-2 wrap-anywhere">
        <div className="flex flex-wrap items-start gap-2">
          <h3 className="text-h3 font-semibold">
            {lesson.subject_name ?? 'Занятие'}
          </h3>
          {lesson.lesson_type && (
            <Badge tone="info">{lesson.lesson_type}</Badge>
          )}
          {lesson.status === 'cancelled' && (
            <Badge tone="destructive">Отменено</Badge>
          )}
        </div>
        {(teachers.length > 0 || lesson.teacher_name) && (
          <p className="text-sm text-muted-foreground">
            {teachers.length ? teachers.join(', ') : lesson.teacher_name}
          </p>
        )}
        {labels.length > 0 && (
          <ul className="flex flex-wrap gap-x-3 text-sm">
            {labels.map(({ label, roomId }, index) => {
              const room = rooms.find((item) => item.id === roomId)
              const campus = room
                ? campuses.find((item) => item.id === room.building_id)
                : campuses.find(
                    (item) => item.code === campusCodeForRoom(label),
                  )
              return (
                <li
                  key={label + index}
                  className="flex flex-wrap items-center gap-x-1 text-muted-foreground"
                >
                  <Icon name="navigation" className="size-4" />
                  {campus ? (
                    <>
                      <Link
                        className="inline-flex min-h-11 items-center text-accent-foreground underline"
                        to={
                          routes.navigation +
                          '?campus=' +
                          encodeURIComponent(campus.code)
                        }
                      >
                        {label} · {campus.name}
                      </Link>
                      <a
                        href={campusLocation(campus.address)}
                        aria-label={'На Яндекс Картах: ' + campus.address}
                        className="inline-flex min-h-11 items-center gap-1 rounded-md px-2 font-medium text-accent-foreground underline"
                      >
                        Карта <Icon name="external" className="size-4" />
                      </a>
                    </>
                  ) : (
                    label
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {subgroups.length > 0 && (
          <p className="text-sm">Подгруппы: {subgroups.join(', ')}</p>
        )}
        <details className="motion-disclosure text-sm">
          <summary className="flex min-h-11 w-fit cursor-pointer items-center gap-1 font-semibold text-accent-foreground">
            <Icon name="down" className="size-4" />
            Подробнее
          </summary>
          {lesson.starts_at && (
            <p>
              {new Intl.DateTimeFormat('ru-RU', {
                dateStyle: 'full',
                timeZone: 'Europe/Moscow',
              }).format(new Date(lesson.starts_at))}
            </p>
          )}
          {lesson.audience === 'unknown' && (
            <p className="text-muted-foreground">
              Подгруппы не указаны в источнике.
            </p>
          )}
          {lesson.source_url &&
            /^https:\/\/rasp\.dmami\.ru(?:\/|$)/.test(lesson.source_url) && (
              <a
                href={lesson.source_url}
                className="inline-flex min-h-11 items-center gap-1 font-semibold text-accent-foreground underline"
              >
                Источник <Icon name="external" className="size-4" />
              </a>
            )}
        </details>
      </div>
    </Card>
  )
}

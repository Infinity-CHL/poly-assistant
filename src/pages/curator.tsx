import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import { curatorGroupsQuery, curatorGroupDayQuery } from '@/entities/staff'
import { GroupDrafts } from '@/widgets/staff/group-drafts'
import { isAccessError } from '@/shared/api/query-errors'
import { routes } from '@/shared/config/routes'
import { moscowDay } from '@/shared/lib/student-date'
import { Button, IconButton } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { Card } from '@/shared/ui/surfaces'
import { LoadingState, ErrorState } from '@/shared/ui/states'
import { addCalendarDays } from '@/shared/lib/moscow-date'

const formatDay = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'long',
  timeZone: 'Europe/Moscow',
})
const formatTime = new Intl.DateTimeFormat('ru-RU', {
  timeStyle: 'short',
  timeZone: 'Europe/Moscow',
})
const navLink =
  'inline-flex min-h-11 items-center rounded-md px-2 font-semibold text-accent-foreground'

export default function CuratorPage() {
  const owner = useAuth().user?.id ?? ''
  const [picked, setPicked] = useState('')
  const [day, setDay] = useState(() => moscowDay(new Date()))
  const groups = useQuery({
    ...curatorGroupsQuery(owner),
    enabled: Boolean(owner),
  })
  const available = groups.isError ? [] : (groups.data ?? [])
  const active = available.find(({ id }) => id === picked) ?? available[0]
  const detail = useQuery({
    ...curatorGroupDayQuery(owner, active?.id ?? '', day),
    enabled: Boolean(owner && active),
  })
  const data = detail.isError ? null : detail.data
  return (
    <>
      <h1 className="text-h1 font-semibold wrap-anywhere">Кабинет куратора</h1>
      {groups.isPending && <LoadingState label="Загрузка учебных групп…" />}
      {groups.isError && (
        <ErrorState
          message={
            isAccessError(groups.error)
              ? 'Для этого раздела нужны права куратора.'
              : 'Не удалось загрузить учебные группы.'
          }
          retry={
            isAccessError(groups.error)
              ? undefined
              : () => void groups.refetch()
          }
        />
      )}
      {groups.isSuccess && !available.length && (
        <Card>Закреплённых групп пока нет.</Card>
      )}
      {active && (
        <>
          <nav aria-label="Разделы кабинета" className="flex flex-wrap gap-1">
            <a className={navLink} href="#curator-groups">
              Группы
            </a>
            <a className={navLink} href="#curator-schedule">
              Расписание
            </a>
            <Link className={navLink} to={routes.documents}>
              Документы
            </Link>
          </nav>
          <section aria-labelledby="curator-groups" className="space-y-2">
            <h2
              id="curator-groups"
              tabIndex={-1}
              className="text-h2 font-semibold wrap-anywhere"
            >
              Мои группы
            </h2>
            <div className="flex flex-wrap gap-2">
              {available.map((group) => (
                <Button
                  key={group.id}
                  variant={active.id === group.id ? 'secondary' : 'outline'}
                  aria-pressed={active.id === group.id}
                  onClick={() => setPicked(group.id)}
                >
                  {group.code}
                </Button>
              ))}
            </div>
          </section>
          {detail.isPending && <LoadingState label="Загрузка данных группы…" />}
          {detail.isError && (
            <ErrorState
              message={
                isAccessError(detail.error)
                  ? 'Доступ к группе закрыт.'
                  : 'Не удалось загрузить данные группы.'
              }
              retry={
                isAccessError(detail.error)
                  ? undefined
                  : () => void detail.refetch()
              }
            />
          )}
          <section aria-labelledby="curator-schedule" className="space-y-3">
            <h2
              id="curator-schedule"
              tabIndex={-1}
              className="text-h2 font-semibold wrap-anywhere"
            >
              Расписание
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <IconButton
                aria-label="Предыдущий день"
                onClick={() =>
                  setDay((current) => addCalendarDays(current, -1))
                }
              >
                <Icon name="left" />
              </IconButton>
              <time dateTime={day} className="font-semibold">
                {formatDay.format(new Date(day + 'T12:00:00Z'))}
              </time>
              <IconButton
                aria-label="Следующий день"
                onClick={() => setDay((current) => addCalendarDays(current, 1))}
              >
                <Icon name="right" />
              </IconButton>
              <Button
                variant="ghost"
                onClick={() => setDay(moscowDay(new Date()))}
              >
                Сегодня
              </Button>
            </div>
            {data &&
              (data.lessons.length ? (
                <ul className="grid gap-2">
                  {data.lessons.map((lesson) => (
                    <li key={lesson.id}>
                      <Card className="wrap-anywhere">
                        <p className="font-semibold">{lesson.title}</p>
                        <p className="text-sm">
                          {formatTime.format(new Date(lesson.start))}–
                          {formatTime.format(new Date(lesson.end))}
                        </p>
                        {[
                          lesson.type,
                          lesson.place,
                          lesson.cancelled ? 'Отменено' : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Card>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  {data.covered
                    ? 'Занятий на этот день нет.'
                    : 'На этот день данные пока не опубликованы.'}
                </p>
              ))}
          </section>
          {import.meta.env.VITE_GROUP_DRAFTS_ENABLED === 'true' && (
            <GroupDrafts key={active.id} owner={owner} group={active.id} />
          )}
          {data && (
            <section aria-labelledby="curator-roster" className="space-y-3">
              <h2
                id="curator-roster"
                className="text-h2 font-semibold wrap-anywhere"
              >
                Студенты
              </h2>
              {data.students.length ? (
                <Card>
                  <ul className="grid gap-2 wrap-anywhere">
                    {data.students.map((name, index) => (
                      <li key={index}>{name ?? 'Имя не указано'}</li>
                    ))}
                  </ul>
                  {data.rosterSize > data.students.length && (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Показано {data.students.length} из {data.rosterSize}.
                    </p>
                  )}
                </Card>
              ) : (
                <p>Профилей в группе пока нет.</p>
              )}
            </section>
          )}
        </>
      )}
    </>
  )
}

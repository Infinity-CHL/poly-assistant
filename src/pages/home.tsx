import { Link, useNavigate } from 'react-router'
import { maxMessageLength, useAssistantChat } from '@/features/assistant-chat'
import { Input } from '@/shared/ui/fields'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import { inboxQuery } from '@/entities/notification'
import { nearestDeadlines, tasksQuery } from '@/entities/task'
import { scheduleQueries } from '@/entities/schedule'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import { addCalendarDays } from '@/shared/lib/moscow-date'
import {
  greetStudent,
  moscowDay,
  moscowDateLabel,
  moscowClock,
} from '@/shared/lib/student-date'
import { universityLinks } from '@/shared/lib/university-links'
import { Button, IconButton } from '@/shared/ui/button'
import { Icon, type IconName } from '@/shared/ui/icon'
import { SectionHeader } from '@/shared/ui/page-heading'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { Badge, Card } from '@/shared/ui/surfaces'
import { LoadingState } from '@/shared/ui/states'

const shortcuts: {
  to: string
  title: string
  description: string
  icon: IconName
  color: string
}[] = [
  {
    to: routes.tasks,
    title: 'Задачи',
    description: 'Учебные дела',
    icon: 'tasks',
    color: 'bg-tasks-surface text-tasks-foreground',
  },
  {
    to: routes.documents,
    title: 'Документы',
    description: 'Справки и инструкции',
    icon: 'documents',
    color: 'bg-documents-surface text-documents-foreground',
  },
  {
    to: routes.navigation,
    title: 'Навигация',
    description: 'Корпуса и аудитории',
    icon: 'navigation',
    color: 'bg-navigation-surface text-navigation-foreground',
  },
]

export default function HomePage() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const { draft, setDraft } = useAssistantChat()
  const id = user?.id ?? ''
  const groupId = profile?.group_id ?? ''
  const group = useQuery({
    ...scheduleQueries.groups(id),
    enabled: Boolean(id && groupId),
    select: (items) => items.find((item) => item.id === groupId),
    staleTime: 60_000,
  })
  const next = useQuery({
    ...scheduleQueries.next(id, {
      groupId,
      subgroupId: profile?.subgroup_id ?? undefined,
    }),
    enabled: Boolean(id && groupId),
  })
  const now = new Date(useMinuteClock())
  const day = moscowDay(now)
  const selection = { groupId, subgroupId: profile?.subgroup_id ?? undefined }
  const todaysLessons = useQuery({
    ...scheduleQueries.day(id, selection, day),
    enabled: Boolean(id && groupId),
  })
  const todayCoverage = useQuery({
    ...scheduleQueries.coverageRange(id, groupId, day, addCalendarDays(day, 1)),
    enabled: Boolean(id && groupId),
  })
  const tasks = useQuery({ ...tasksQuery(id), enabled: Boolean(id) })
  const inbox = useQuery({ ...inboxQuery(id), enabled: Boolean(id) })
  const active = tasks.data?.filter((task) => task.status === 'pending')
  const deadlines = nearestDeadlines(tasks.data ?? [])
  const lesson = next.data

  return (
    <div className="grid gap-6 lg:gap-8">
      <header className="flex items-center gap-3 sm:gap-6">
        <div className="min-w-0 flex-1">
          <time
            dateTime={moscowDay(now)}
            className="mb-2 block text-sm font-medium text-muted-foreground first-letter:uppercase"
          >
            {moscowDateLabel(now)}
          </time>
          <h1 className="text-display font-semibold tracking-tight wrap-anywhere">
            {greetStudent(now)}
            {profile?.display_name ? ', ' + profile.display_name : ''}
          </h1>
          <div className="mt-3">
            <Badge tone="brand">
              {group.isPending
                ? 'Загружаем группу…'
                : group.data
                  ? 'Группа ' + group.data.code
                  : 'Группа недоступна'}
            </Badge>
          </div>
        </div>
        <PolyPersona
          state="greeting"
          size={112}
          className="w-20 shrink-0 sm:w-28"
        />
      </header>
      <section className="rounded-xl bg-assistant-surface px-4 py-6 sm:px-8 lg:px-10">
        <div className="min-w-0 max-w-lg">
          <h2 className="text-h1 font-semibold tracking-tight">
            {brand.assistantName} рядом
          </h2>
          <p className="mt-2 max-w-[31ch] text-sm text-foreground sm:text-base">
            Пары, справки и жизнь в Политехе в одном месте.
          </p>
          <form
            className="mt-4 flex min-w-0 items-center rounded-full border border-control-border bg-surface p-1 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus"
            onSubmit={(event) => {
              event.preventDefault()
              void navigate(routes.assistant)
            }}
          >
            <label htmlFor="home-assistant-draft" className="sr-only">
              Вопрос Поли
            </label>
            <Input
              id="home-assistant-draft"
              placeholder="Напиши вопрос…"
              className="flex-1 rounded-full border-0 bg-transparent focus-visible:outline-none"
              value={draft}
              maxLength={maxMessageLength}
              onChange={(event) => setDraft(event.target.value)}
            />
            <IconButton
              type="submit"
              variant="default"
              aria-label="Отправить вопрос Поли"
            >
              <Icon name="send" />
            </IconButton>
          </form>
        </div>
      </section>
      <section>
        <SectionHeader
          title="Твой день"
          action={
            <Link
              className="inline-flex min-h-11 items-center gap-1 rounded-md text-sm font-semibold text-accent-foreground hover:underline"
              to={routes.schedule}
            >
              Все пары <Icon name="right" className="size-4" />
            </Link>
          }
        />
        <Card className="flex items-start gap-3 sm:gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-md bg-schedule-surface text-schedule-foreground">
            <Icon name="schedule" variant="bold-duotone" className="size-6" />
          </span>
          <div className="min-w-0 space-y-1 wrap-anywhere">
            <h3 className="text-h3 font-semibold">Ближайшее занятие</h3>
            {next.isPending ? (
              <LoadingState label="Загружаем расписание…" />
            ) : next.isError ? (
              <div className="text-destructive">
                <p role="alert">Не удалось загрузить расписание.</p>
                <Button
                  variant="outline"
                  className="mt-2"
                  onClick={() => void next.refetch()}
                >
                  Повторить
                </Button>
              </div>
            ) : lesson ? (
              <>
                <Link
                  className="inline-flex min-h-11 items-center font-semibold text-accent-foreground underline"
                  to={
                    routes.schedule +
                    (lesson.starts_at
                      ? '?date=' + moscowDay(new Date(lesson.starts_at))
                      : '')
                  }
                >
                  {lesson.subject_name ?? 'Занятие'}
                </Link>
                {lesson.starts_at && (
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {moscowDateLabel(new Date(lesson.starts_at))},{' '}
                    {moscowClock(lesson.starts_at)}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Данные о ближайшей паре пока не загружены.
                </p>
                <a
                  href={universityLinks.schedule}
                  className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-accent-foreground hover:underline"
                >
                  Официальное расписание{' '}
                  <Icon name="external" className="size-4" />
                </a>
              </>
            )}
          </div>
        </Card>
      </section>
      <section>
        <div className="grid gap-2 sm:grid-cols-3">
          <StatusLink
            to={routes.schedule}
            title="Пар сегодня"
            value={
              todaysLessons.isError || todayCoverage.isError
                ? 'Не удалось загрузить'
                : todaysLessons.isPending || todayCoverage.isPending
                  ? 'Загрузка…'
                  : todayCoverage.data?.length || todaysLessons.data?.length
                    ? String(
                        todaysLessons.data?.filter(
                          (item) => item.status === 'scheduled',
                        ).length ?? 0,
                      )
                    : 'Данных пока нет'
            }
          />
          <StatusLink
            to={routes.tasks}
            title="Активные задачи"
            value={
              tasks.isError
                ? 'Не удалось загрузить'
                : active
                  ? String(active.length)
                  : 'Загрузка…'
            }
          />
          <StatusLink
            to={routes.notifications}
            title="Непрочитанные"
            value={
              inbox.isError
                ? 'Не удалось загрузить'
                : inbox.data
                  ? String(inbox.data.unread)
                  : 'Загрузка…'
            }
          />
        </div>
      </section>
      <section>
        <SectionHeader
          title="Дедлайны"
          action={
            <Link
              to={routes.tasks}
              className="inline-flex min-h-11 items-center font-semibold text-accent-foreground"
            >
              Все задачи
            </Link>
          }
        />
        <Card>
          {tasks.isPending ? (
            <LoadingState label="Загружаем задачи…" />
          ) : tasks.isError ? (
            <p role="alert">
              Не удалось загрузить дедлайны.{' '}
              <Button variant="outline" onClick={() => void tasks.refetch()}>
                Повторить
              </Button>
            </p>
          ) : deadlines?.length ? (
            <ul className="grid gap-2">
              {deadlines.map((task) => (
                <li
                  key={task.id}
                  className="flex flex-wrap justify-between gap-2"
                >
                  <Link
                    to={routes.tasks}
                    className="inline-flex min-h-11 items-center font-semibold text-accent-foreground wrap-anywhere"
                  >
                    {task.title}
                  </Link>
                  <time
                    className="inline-flex min-h-11 items-center text-sm text-muted-foreground tabular-nums"
                    dateTime={task.due_at}
                  >
                    {moscowDateLabel(new Date(task.due_at))},{' '}
                    {moscowClock(task.due_at)}
                  </time>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">
              У активных задач пока нет дедлайнов.
            </p>
          )}
        </Card>
      </section>
      <section>
        <SectionHeader title="Быстрый доступ" />
        <ul className="grid gap-2 sm:grid-cols-3 sm:gap-3">
          {shortcuts.map(({ to, title, description, icon, color }) => (
            <li key={to} className="min-w-0">
              <Link
                to={to}
                className="flex min-h-18 items-center gap-3 rounded-lg border border-border bg-surface p-3 transition-colors hover:bg-muted sm:min-h-32 sm:flex-col sm:items-start"
              >
                <span
                  className={
                    'grid size-10 shrink-0 place-items-center rounded-md ' +
                    color
                  }
                >
                  <Icon name={icon} variant="bold-duotone" className="size-6" />
                </span>
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-sm text-muted-foreground">
                    {description}
                  </span>
                </span>
                <Icon
                  name="right"
                  className="text-muted-foreground sm:hidden"
                />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function StatusLink({
  to,
  title,
  value,
}: {
  to: string
  title: string
  value: string
}) {
  return (
    <Link
      to={to}
      className="grid min-h-16 gap-1 rounded-lg border border-border bg-surface px-3 py-2 hover:bg-muted"
    >
      <span className="text-sm text-muted-foreground">{title}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </Link>
  )
}

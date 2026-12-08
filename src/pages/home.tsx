import { useLanguage } from '@/shared/i18n'
import { winterActive } from '@/shared/theme/winter-season'
import { WinterSnow } from '@/shared/ui/winter-snow'
import { ProfileBadge } from '@/entities/achievement'
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  VoiceInputButton,
  VoiceInputFeedback,
  useVoiceInput,
} from '@/features/voice-input'
import { maxMessageLength, useAssistantChat } from '@/features/assistant-chat'
import { Input } from '@/shared/ui/fields'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import { normalizeProfileName } from '@/shared/lib/profile-name'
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
import { queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
import { useTheme } from '@/shared/theme/theme-context'
import { Icon, type IconName } from '@/shared/ui/icon'
import { SectionHeader } from '@/shared/ui/page-heading'
import { InstallEntry } from '@/features/pwa-install'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { Badge, Card } from '@/shared/ui/surfaces'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'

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
  const name = normalizeProfileName(profile?.display_name ?? '')
  const navigate = useNavigate()
  const { draft, setDraft } = useAssistantChat()
  const { preferences, motionEnabled } = useTheme()
  const { language } = useLanguage()
  const voiceEnabled = preferences.voice
  const voice = useVoiceInput({
    value: draft,
    onChange: setDraft,
    maxLength: maxMessageLength,
    disabled: !voiceEnabled,
  })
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
  const winter = winterActive(now, preferences.winter)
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
  const taskData = readableQueryData(tasks)
  const inboxData = readableQueryData(inbox)
  const lessonData = readableQueryData(todaysLessons)
  const coverageData = readableQueryData(todayCoverage)
  const lesson = readableQueryData(next)
  const groupData = readableQueryData(group)
  const active = taskData?.filter((task) => task.status === 'pending')
  const deadlines = nearestDeadlines(taskData ?? [])

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6 wrap-anywhere lg:gap-8">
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
            {name ? ', ' + name : ''}
            <ProfileBadge owner={user?.id} />
          </h1>
          <div className="mt-3">
            <Badge tone="brand" className="max-w-full wrap-anywhere">
              {group.isPending && groupId ? (
                <span role="status">
                  <span className="sr-only">Загружаем группу…</span>
                  <Skeleton className="w-24" />
                </span>
              ) : groupData ? (
                'Группа ' + groupData.code
              ) : (
                'Группа недоступна'
              )}
            </Badge>
          </div>
          {winter && (
            <p
              className="mt-2 text-sm font-medium text-accent-foreground"
              data-winter-greeting
            >
              {language === 'en'
                ? 'Happy holidays!'
                : 'Счастливых праздников!'}
            </p>
          )}
        </div>
        <div
          className="relative isolate w-[min(5rem,26vw)] shrink-0 sm:w-28"
          data-winter-scene={winter || undefined}
        >
          {winter && motionEnabled && !preferences.highContrast && (
            <WinterSnow />
          )}
          <PolyPersona
            star
            greet
            motion="calm"
            size={112}
            winter={winter}
            className="relative w-full"
          />
        </div>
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
            className="mt-4 grid gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              voice.cancel()
              void navigate(routes.assistant)
            }}
          >
            <div className="a11y-field flex min-w-0 items-center rounded-full border border-control-border bg-surface p-1">
              <label htmlFor="home-assistant-draft" className="sr-only">
                Вопрос Поли
              </label>
              <Input
                id="home-assistant-draft"
                placeholder="Напиши вопрос…"
                className="flex-1 rounded-full border-0 bg-transparent"
                value={draft}
                maxLength={maxMessageLength}
                onChange={(event) => voice.edit(event.target.value)}
              />
              {voiceEnabled && <VoiceInputButton voice={voice} />}
              <IconButton
                type="submit"
                variant="default"
                aria-label="Отправить вопрос Поли"
              >
                <Icon name="send" />
              </IconButton>
            </div>
            {voiceEnabled && <VoiceInputFeedback voice={voice} />}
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
            {next.isPending && groupId ? (
              <SkeletonStatus
                label="Загружаем расписание…"
                className="grid gap-1"
              >
                <div className="flex h-11 items-center">
                  <Skeleton className="h-5 w-48" />
                </div>
                <Skeleton className="h-5 w-36" />
              </SkeletonStatus>
            ) : next.isError && !lesson ? (
              <div className="text-destructive">
                <p role="alert">
                  {queryErrorMessage(
                    next.error,
                    'Не удалось загрузить расписание.',
                  )}
                </p>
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
                  className="motion-reveal inline-flex min-h-11 items-center font-semibold text-accent-foreground underline"
                  to={
                    routes.schedule +
                    (lesson.starts_at
                      ? '?date=' + moscowDay(new Date(lesson.starts_at))
                      : '')
                  }
                >
                  {lesson.subject_name ?? 'Занятие'}
                </Link>
                {next.isError && (
                  <div>
                    <p role="status" className="text-sm text-muted-foreground">
                      {queryErrorMessage(
                        next.error,
                        'Не удалось обновить расписание.',
                        true,
                      )}
                    </p>
                    <Button variant="ghost" onClick={() => void next.refetch()}>
                      Повторить
                    </Button>
                  </div>
                )}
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
              (todaysLessons.isError && lessonData === undefined) ||
              (todayCoverage.isError && coverageData === undefined) ? (
                'Не удалось загрузить'
              ) : groupId &&
                (todaysLessons.isPending || todayCoverage.isPending) ? (
                <StatusSkeleton />
              ) : coverageData?.length || lessonData?.length ? (
                String(
                  lessonData?.filter((item) => item.status === 'scheduled')
                    .length ?? 0,
                )
              ) : (
                'Данных пока нет'
              )
            }
          />
          <StatusLink
            to={routes.tasks}
            title="Активные задачи"
            value={
              tasks.isError && taskData === undefined ? (
                'Не удалось загрузить'
              ) : active ? (
                String(active.length)
              ) : (
                <StatusSkeleton />
              )
            }
          />
          <StatusLink
            to={routes.notifications}
            title="Непрочитанные"
            value={
              inbox.isError && inboxData === undefined ? (
                'Не удалось загрузить'
              ) : inboxData ? (
                String(inboxData.unread)
              ) : (
                <StatusSkeleton />
              )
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
            <SkeletonStatus label="Загружаем задачи…" className="grid gap-2">
              {[0, 1, 2].map((index) => (
                <div
                  key={index}
                  className="flex min-h-11 items-center justify-between gap-3"
                >
                  <Skeleton className="h-5 w-2/5" />
                  <Skeleton className="h-5 w-1/3" />
                </div>
              ))}
            </SkeletonStatus>
          ) : tasks.isError && taskData === undefined ? (
            <p role="alert">
              Не удалось загрузить дедлайны.{' '}
              <Button variant="outline" onClick={() => void tasks.refetch()}>
                Повторить
              </Button>
            </p>
          ) : deadlines?.length ? (
            <ul className="motion-reveal grid gap-2">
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
      <InstallEntry placement="home" />
    </div>
  )
}

function StatusSkeleton() {
  return (
    <span role="status">
      <span className="sr-only">Загрузка…</span>
      <Skeleton className="h-6 w-8" />
    </span>
  )
}

function StatusLink({
  to,
  title,
  value,
}: {
  to: string
  title: string
  value: ReactNode
}) {
  return (
    <Link
      to={to}
      className="grid min-h-16 gap-1 rounded-lg border border-border bg-surface px-3 py-2 hover:bg-muted"
    >
      <span className="text-sm text-muted-foreground">{title}</span>
      <span
        className={
          typeof value === 'string'
            ? 'motion-reveal font-semibold tabular-nums'
            : 'font-semibold tabular-nums'
        }
      >
        {value}
      </span>
    </Link>
  )
}

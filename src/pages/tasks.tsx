import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import { inboxKey } from '@/entities/notification'
import {
  defaultStudyPlanFilters,
  makeStudyPlan,
  refreshTasks,
  taskGroups,
  taskApi,
  taskPriorities,
  tasksQuery,
  type StudentTask,
  type TaskDraft,
  type StudyPlanFilters,
  type TaskPriority,
} from '@/entities/task'
import { moscowInstant } from '@/shared/lib/moscow-date'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import { isTemporaryQueryError, queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
import { Button } from '@/shared/ui/button'
import { Input, SearchInput, Select, Textarea } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { PageHeader } from '@/shared/ui/page-heading'
import { Badge, Card } from '@/shared/ui/surfaces'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { EmptyState, ErrorState } from '@/shared/ui/states'

const statusLabels: Record<StudyPlanFilters['status'], string> = {
  all: 'Все',
  active: 'Активные',
  completed: 'Выполненные',
}
const dateDisplay = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Europe/Moscow',
  dateStyle: 'medium',
  timeStyle: 'short',
})
const editDisplay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
type Action =
  | { type: 'save'; draft: TaskDraft; id?: string }
  | { type: 'status'; task: StudentTask }
  | { type: 'remove'; id: string }

function TaskEditor({
  task,
  busy,
  cancel,
  save,
}: {
  task?: StudentTask
  busy: boolean
  cancel: () => void
  save: (draft: TaskDraft) => void
}) {
  const [error, setError] = useState('')
  const name = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    name.current?.focus({ preventScroll: true })
    name.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const values = new FormData(event.currentTarget)
    const title = String(values.get('title') ?? '').trim()
    if (!title) return setError('Введи название задачи.')
    const date = String(values.get('due') ?? '')
    let due_at: string | null = null
    try {
      if (date) due_at = moscowInstant(date.slice(0, 10), date.slice(11, 16))
    } catch {
      setError('Проверь дату и время дедлайна.')
      return
    }
    save({
      title,
      description: String(values.get('description') ?? '').trim() || null,
      due_at,
      priority: String(values.get('priority') ?? 'normal'),
    })
  }
  return (
    <Card className="motion-reveal mb-5 max-w-2xl">
      <h2 className="mb-4 text-h3 font-semibold">
        {task ? 'Редактировать задачу' : 'Новая задача'}
      </h2>
      {error && (
        <p role="alert" className="mb-3 text-destructive">
          {error}
        </p>
      )}
      <form onSubmit={submit}>
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          <label className="grid gap-1">
            Название
            <Input
              ref={name}
              name="title"
              required
              maxLength={240}
              defaultValue={task?.title}
            />
          </label>
          <label className="grid gap-1">
            Описание
            <Textarea
              name="description"
              maxLength={4000}
              rows={3}
              defaultValue={task?.description ?? ''}
            />
          </label>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <label className="grid min-w-0 gap-1">
              Дедлайн (МСК)
              <Input
                name="due"
                type="datetime-local"
                defaultValue={
                  task?.due_at
                    ? editDisplay
                        .format(new Date(task.due_at))
                        .replace(' ', 'T')
                    : ''
                }
              />
            </label>
            <label className="grid gap-1">
              Приоритет
              <Select name="priority" defaultValue={task?.priority ?? 'normal'}>
                {Object.entries(taskPriorities).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy}>
              {busy ? 'Сохраняем…' : 'Сохранить задачу'}
            </Button>
            <Button variant="ghost" onClick={cancel}>
              Отмена
            </Button>
          </div>
        </fieldset>
      </form>
    </Card>
  )
}

function DeleteDialog({
  title,
  busy,
  failed,
  onClose,
  onConfirm,
}: {
  title: string | undefined
  busy: boolean
  failed: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  const [lastTitle, setLastTitle] = useState(title)
  if (title !== undefined && title !== lastTitle) setLastTitle(title)
  return (
    <MotionDialog
      open={title !== undefined}
      onDismiss={onClose}
      aria-labelledby="delete-title"
      className="fixed m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-border bg-surface p-5 text-foreground backdrop:bg-background/75"
    >
      <h2 id="delete-title" className="text-h3 font-semibold">
        Удалить задачу?
      </h2>
      <p className="mt-2 wrap-anywhere">{lastTitle}</p>
      {failed && (
        <p role="alert" className="text-destructive">
          Не удалось удалить задачу. Попробуй ещё раз.
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" autoFocus disabled={busy} onClick={onClose}>
          Отмена
        </Button>
        <Button variant="destructive" disabled={busy} onClick={onConfirm}>
          Удалить задачу
        </Button>
      </div>
    </MotionDialog>
  )
}

export default function TasksPage() {
  const owner = useAuth().user?.id ?? ''
  const cache = useQueryClient()
  const query = useQuery({ ...tasksQuery(owner), enabled: Boolean(owner) })
  const [filters, setFilters] = useState(defaultStudyPlanFilters)
  const [edit, setEdit] = useState<StudentTask | 'new' | null>(null)
  const [remove, setRemove] = useState<StudentTask | null>(null)
  const now = useMinuteClock()
  const action = useMutation({
    mutationFn: (cmd: Action) => {
      if (cmd.type === 'remove') return taskApi.remove(owner, cmd.id)
      if (cmd.type === 'status')
        return taskApi.update(owner, cmd.task.id, {
          status: cmd.task.status === 'completed' ? 'pending' : 'completed',
        })
      return cmd.id
        ? taskApi.update(owner, cmd.id, cmd.draft)
        : taskApi.create(cmd.draft)
    },
    onError(error, cmd) {
      if (cmd.type === 'save' && !cmd.id && isTemporaryQueryError(error)) {
        setEdit(null)
        void refreshTasks(cache, owner)
      }
    },
    async onSuccess(_data, cmd) {
      if (cmd.type === 'save') setEdit(null)
      if (cmd.type === 'remove') setRemove(null)
      await Promise.all([
        refreshTasks(cache, owner),
        cache.invalidateQueries({ queryKey: inboxKey(owner) }),
      ])
    },
  })
  const tasks = readableQueryData(query)
  const uncertainCreate = action.variables?.type === 'save' && !action.variables.id && isTemporaryQueryError(action.error)
  const { counts, groups } = makeStudyPlan(tasks ?? [], filters, now)
  const filtered =
    filters.status !== 'all' ||
    filters.deadline !== 'all' ||
    filters.priority !== 'all' ||
    Boolean(filters.search.trim())
  const deadlineLabels = {
    all: 'Все сроки',
    overdue: taskGroups.overdue,
    today: taskGroups.today,
    tomorrow: taskGroups.tomorrow,
    upcoming: taskGroups.upcoming,
    undated: taskGroups.undated,
  }
  return (
    <>
      <PageHeader
        title="Мои задачи"
        action={
          <Button
            disabled={action.isPending}
            onClick={() => {
              action.reset()
              setEdit('new')
            }}
          >
            <Icon name="tasks" /> Новая задача
          </Button>
        }
      />
      {action.isError && !remove && (
        <div className="mb-4">
          <ErrorState
            message={uncertainCreate ? 'Связь прервалась при создании. Проверь список задач перед повторным сохранением.' : 'Не удалось изменить задачу.'}
            retry={() => {
              if (uncertainCreate) void query.refetch()
              else if (action.variables) action.mutate(action.variables)
            }}
          />
        </div>
      )}
      {edit && (
        <TaskEditor
          key={edit === 'new' ? 'new' : edit.id}
          task={edit === 'new' ? undefined : edit}
          busy={action.isPending}
          cancel={() => setEdit(null)}
          save={(draft) =>
            action.mutate({
              type: 'save',
              draft,
              id: edit === 'new' ? undefined : edit.id,
            })
          }
        />
      )}
      {query.isPending ? (
        <SkeletonStatus
          label="Загружаем сводку…"
          className="mb-4 grid grid-cols-3 gap-2"
        >
          {[0, 1, 2].map((index) => (
            <Card key={index} className="min-h-20 p-3">
              <Skeleton className="h-6 w-10" />
              <Skeleton className="mt-1 h-4 w-20" />
            </Card>
          ))}
        </SkeletonStatus>
      ) : (
        tasks && (
          <dl
            aria-label="Сводка по задачам"
            className="motion-reveal mb-4 grid grid-cols-3 gap-2"
          >
            <Card className="min-h-20 p-3">
              <dt className="text-xs text-muted-foreground wrap-anywhere">
                Активные
              </dt>
              <dd className="mt-1 text-h2 font-semibold tabular-nums">
                {counts.active}
              </dd>
            </Card>
            <Card className="min-h-20 p-3">
              <dt className="text-xs text-muted-foreground wrap-anywhere">
                Просроченные
              </dt>
              <dd className="mt-1 text-h2 font-semibold text-destructive tabular-nums">
                {counts.overdue}
              </dd>
            </Card>
            <Card className="min-h-20 p-3">
              <dt className="text-xs text-muted-foreground wrap-anywhere">
                Выполненные
              </dt>
              <dd className="mt-1 text-h2 font-semibold tabular-nums">
                {counts.completed}
              </dd>
            </Card>
          </dl>
        )
      )}
      <Card
        className="mb-4 grid min-w-0 gap-3"
        role="group"
        aria-label="Фильтры задач"
      >
        <label className="grid min-w-0 gap-1 text-sm font-medium">
          Поиск по названию
          <SearchInput
            value={filters.search}
            maxLength={240}
            placeholder="Например, лабораторная"
            onChange={(event) =>
              setFilters({ ...filters, search: event.target.value })
            }
          />
        </label>
        <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Статус
            <Select
              value={filters.status}
              onChange={(event) =>
                setFilters({
                  ...filters,
                  status: event.target.value as StudyPlanFilters['status'],
                })
              }
            >
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Срок
            <Select
              value={filters.deadline}
              onChange={(event) =>
                setFilters({
                  ...filters,
                  deadline: event.target.value as StudyPlanFilters['deadline'],
                })
              }
            >
              {Object.entries(deadlineLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <label className="col-span-2 grid min-w-0 gap-1 text-sm font-medium sm:col-span-1">
            Приоритет
            <Select
              value={filters.priority}
              onChange={(event) =>
                setFilters({
                  ...filters,
                  priority: event.target.value as StudyPlanFilters['priority'],
                })
              }
            >
              <option value="all">Все приоритеты</option>
              {Object.entries(taskPriorities).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
        </div>
      </Card>
      {query.isPending && (
        <SkeletonStatus
          label="Загружаем задачи…"
          className="grid max-w-3xl gap-3"
        >
          {[0, 1, 2].map((index) => (
            <Card key={index}>
              <Skeleton className="h-6 w-48" />
              <Skeleton className="mt-3 h-6 w-32" />
              <div className="mt-3 flex flex-wrap gap-1">
                <Skeleton className="h-11 w-24 rounded-full" />
                <Skeleton className="h-11 w-22 rounded-full" />
                <Skeleton className="h-11 w-20 rounded-full" />
              </div>
            </Card>
          ))}
        </SkeletonStatus>
      )}
      {query.isError && (
        <ErrorState
          message={queryErrorMessage(query.error, 'Не удалось загрузить задачи.', Boolean(tasks?.length))}
          retry={() => void query.refetch()}
        />
      )}
      {!query.isError && tasks && !groups.length && (
        <EmptyState
          icon="tasks"
          title={tasks.length ? 'Задачи не найдены' : 'Задач пока нет'}
          description={
            tasks.length
              ? 'Измени запрос или сбрось фильтры.'
              : 'Добавь задачу, чтобы следить за её дедлайном.'
          }
          action={
            filtered && (
              <Button
                variant="outline"
                onClick={() => setFilters(defaultStudyPlanFilters)}
              >
                Сбросить фильтры
              </Button>
            )
          }
        />
      )}
      {groups.length > 0 && (
        <div className="motion-reveal grid max-w-3xl gap-5">
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={'task-group-' + group.id}>
              <h2
                id={'task-group-' + group.id}
                className="mb-2 text-h3 font-semibold"
              >
                {group.title}
              </h2>
              <ul className="grid gap-3">
                {group.tasks.map((task) => (
                  <li key={task.id}>
                    <TaskCard
                      task={task}
                      overdue={group.id === 'overdue'}
                      busy={action.isPending}
                      onStatus={() => action.mutate({ type: 'status', task })}
                      onEdit={() => {
                        action.reset()
                        setEdit(task)
                      }}
                      onRemove={() => {
                        action.reset()
                        setRemove(task)
                      }}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <DeleteDialog
        title={remove?.title}
        busy={action.isPending}
        failed={action.isError}
        onClose={() => setRemove(null)}
        onConfirm={() => {
          if (remove) action.mutate({ type: 'remove', id: remove.id })
        }}
      />
    </>
  )
}

function TaskCard({
  task,
  overdue,
  busy,
  onStatus,
  onEdit,
  onRemove,
}: {
  task: StudentTask
  overdue: boolean
  busy: boolean
  onStatus: () => void
  onEdit: () => void
  onRemove: () => void
}) {
  const completed = task.status === 'completed'
  return (
    <Card className={overdue ? 'border-destructive/45' : undefined}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 text-h3 font-semibold wrap-anywhere">
          {task.title}
        </h3>
        {completed && <Badge tone="success">Выполнена</Badge>}
      </div>
      {task.description && (
        <p className="mt-1 whitespace-pre-wrap text-muted-foreground wrap-anywhere">
          {task.description}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {task.due_at && Number.isFinite(Date.parse(task.due_at)) ? (
          <time
            dateTime={task.due_at}
            className={
              overdue
                ? 'font-semibold text-destructive tabular-nums'
                : 'tabular-nums'
            }
          >
            {dateDisplay.format(new Date(task.due_at))} МСК
          </time>
        ) : (
          <span className="text-muted-foreground">Без срока</span>
        )}
        <Badge tone={task.priority === 'high' ? 'warning' : 'neutral'}>
          {taskPriorities[task.priority as TaskPriority] ??
            taskPriorities.normal}{' '}
          приоритет
        </Badge>
      </div>
      <div className="mt-3 flex flex-wrap gap-1">
        <Button variant="secondary" disabled={busy} onClick={onStatus}>
          {!completed && <Icon name="check" />}
          {completed ? 'Вернуть в активные' : 'Завершить'}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onEdit}>
          Изменить
        </Button>
        <Button
          variant="ghost"
          className="text-destructive"
          disabled={busy}
          onClick={onRemove}
        >
          Удалить
        </Button>
      </div>
    </Card>
  )
}

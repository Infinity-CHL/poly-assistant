import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import { inboxKey } from '@/entities/notification'
import {
  isOverdue,
  matchesTaskFilter,
  taskApi,
  taskPriorities,
  tasksKey,
  tasksQuery,
  type StudentTask,
  type TaskDraft,
  type TaskFilter,
  type TaskPriority,
} from '@/entities/task'
import { moscowInstant } from '@/shared/lib/moscow-date'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { Button } from '@/shared/ui/button'
import { Input, Select, Textarea } from '@/shared/ui/fields'
import { PageHeader } from '@/shared/ui/page-heading'
import { Badge, Card } from '@/shared/ui/surfaces'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'

const filters: Record<TaskFilter, string> = {
  all: 'Все',
  active: 'Активные',
  completed: 'Выполненные',
  overdue: 'Просроченные',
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
    <Card className="mb-5 max-w-2xl">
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
  title: string
  busy: boolean
  failed: boolean
  onClose: () => void
  onConfirm: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="delete-title"
      className="fixed m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-border bg-surface p-5 text-foreground backdrop:bg-background/75"
    >
      <h2 id="delete-title" className="text-h3 font-semibold">
        Удалить задачу?
      </h2>
      <p className="mt-2 wrap-anywhere">{title}</p>
      {failed && (
        <p role="alert" className="text-destructive">
          Не удалось удалить задачу. Попробуй ещё раз.
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="outline"
          autoFocus
          disabled={busy}
          onClick={() => ref.current?.close()}
        >
          Отмена
        </Button>
        <Button variant="destructive" disabled={busy} onClick={onConfirm}>
          Удалить задачу
        </Button>
      </div>
    </dialog>
  )
}

export default function TasksPage() {
  const owner = useAuth().user?.id ?? ''
  const cache = useQueryClient()
  const query = useQuery({ ...tasksQuery(owner), enabled: Boolean(owner) })
  const [filter, setFilter] = useState<TaskFilter>('all')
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
    async onSuccess(_data, cmd) {
      if (cmd.type === 'save') setEdit(null)
      if (cmd.type === 'remove') setRemove(null)
      await Promise.all([
        cache.invalidateQueries({ queryKey: tasksKey(owner) }),
        cache.invalidateQueries({ queryKey: inboxKey(owner) }),
      ])
    },
  })
  const tasks =
    query.data?.filter((task) => matchesTaskFilter(task, filter, now)) ?? []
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
            Новая задача
          </Button>
        }
      />
      {action.isError && !remove && (
        <div className="mb-4">
          <ErrorState
            message="Не удалось изменить задачу."
            retry={() => action.variables && action.mutate(action.variables)}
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
      <div
        role="group"
        aria-label="Фильтр задач"
        className="mb-4 flex flex-wrap gap-2"
      >
        {(Object.entries(filters) as [TaskFilter, string][]).map(
          ([key, text]) => (
            <Button
              key={key}
              variant={filter === key ? 'secondary' : 'ghost'}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {text}
            </Button>
          ),
        )}
      </div>
      {query.isPending && <LoadingState label="Загружаем задачи…" />}
      {query.isError && (
        <ErrorState
          message="Не удалось загрузить задачи."
          retry={() => void query.refetch()}
        />
      )}
      {query.isSuccess && !tasks.length && (
        <EmptyState
          icon="tasks"
          title={
            filter === 'all' ? 'Задач пока нет' : 'В этом списке нет задач'
          }
          description={
            filter === 'all'
              ? 'Добавь задачу, чтобы следить за её дедлайном.'
              : 'Выбери другой фильтр.'
          }
        />
      )}
      {tasks.length > 0 && (
        <ul className="grid max-w-3xl gap-3">
          {tasks.map((task) => (
            <li key={task.id}>
              <Card>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-h3 font-semibold wrap-anywhere">
                    {task.title}
                  </h2>
                  {task.status === 'completed' ? (
                    <Badge tone="success">Выполнена</Badge>
                  ) : isOverdue(task, now) ? (
                    <Badge tone="destructive">Просрочена</Badge>
                  ) : null}
                </div>
                {task.description && (
                  <p className="mt-1 whitespace-pre-wrap text-muted-foreground wrap-anywhere">
                    {task.description}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-baseline gap-2">
                  {task.due_at && (
                    <time
                      dateTime={task.due_at}
                      className="text-sm tabular-nums"
                    >
                      {dateDisplay.format(new Date(task.due_at))} МСК
                    </time>
                  )}
                  <Badge
                    tone={task.priority === 'high' ? 'warning' : 'neutral'}
                  >
                    {taskPriorities[task.priority as TaskPriority] ??
                      taskPriorities.normal}
                  </Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  <Button
                    variant="secondary"
                    disabled={action.isPending}
                    onClick={() => action.mutate({ type: 'status', task })}
                  >
                    {task.status === 'completed'
                      ? 'Вернуть в активные'
                      : 'Выполнено'}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={action.isPending}
                    onClick={() => {
                      action.reset()
                      setEdit(task)
                      window.scrollTo({ top: 0 })
                    }}
                  >
                    Изменить
                  </Button>
                  <Button
                    variant="ghost"
                    className="text-destructive"
                    disabled={action.isPending}
                    onClick={() => {
                      action.reset()
                      setRemove(task)
                    }}
                  >
                    Удалить
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {remove && (
        <DeleteDialog
          title={remove.title}
          busy={action.isPending}
          failed={action.isError}
          onClose={() => setRemove(null)}
          onConfirm={() => action.mutate({ type: 'remove', id: remove.id })}
        />
      )}
    </>
  )
}

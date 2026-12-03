import { useRef, useState } from 'react'
import { taskPriorities } from '@/entities/task'
import type {
  TaskAction,
  TaskActionDecision,
  TaskActionValues,
} from '@/shared/lib/task-action'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { Button } from '@/shared/ui/button'

const names = {
  create_task: 'Создать задачу',
  update_task: 'Изменить задачу',
  complete_task: 'Завершить задачу',
  delete_task: 'Удалить задачу',
}
const statuses = {
  awaiting_confirmation: 'Ожидает подтверждения',
  processing: 'Проверяем результат…',
  completed: 'Действие выполнено',
  cancelled: 'Действие отменено',
  failed: 'Выполнить действие не удалось',
  expired:
    'Предложение истекло или задача изменилась. Попроси Поли подготовить его заново.',
}
const deadline = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Moscow',
})

function Details({ values }: { values: TaskActionValues }) {
  return (
    <dl className="space-y-1 text-sm">
      <div>
        <dt className="inline text-muted-foreground">Название </dt>
        <dd className="inline wrap-anywhere">{values.title}</dd>
      </div>
      <div>
        <dt className="inline text-muted-foreground">Дедлайн </dt>
        <dd className="inline">
          {values.dueAt
            ? deadline.format(new Date(values.dueAt)) + ' (МСК)'
            : 'Без срока'}
        </dd>
      </div>
      <div>
        <dt className="inline text-muted-foreground">Приоритет </dt>
        <dd className="inline">{taskPriorities[values.priority]}</dd>
      </div>
      <div>
        <dt className="inline text-muted-foreground">Статус </dt>
        <dd className="inline">
          {values.status === 'completed' ? 'Выполнена' : 'Активна'}
        </dd>
      </div>
    </dl>
  )
}

export function TaskActionCard({
  action,
  decide,
}: {
  action: TaskAction
  decide?: (decision: TaskActionDecision) => Promise<TaskAction>
}) {
  const now = useMinuteClock()
  const busy = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const [processing, setProcessing] = useState(false)
  const [result, setResult] = useState<TaskAction>()
  const [error, setError] = useState(false)
  const status =
    action.state !== 'awaiting_confirmation'
      ? action.state
      : (result?.state ??
        (processing
          ? 'processing'
          : Date.parse(action.expiresAt) <= now
            ? 'expired'
            : action.state))
  const deletion = action.kind === 'delete_task'

  async function submit(
    decision: TaskActionDecision,
    trigger: HTMLButtonElement,
  ) {
    if (busy.current || status !== 'awaiting_confirmation' || !decide) return
    busy.current = true
    setProcessing(true)
    setError(false)
    try {
      const outcome = await decide(decision)
      if (document.activeElement === trigger)
        heading.current?.focus({ preventScroll: true })
      setResult(outcome)
    } catch {
      setError(true)
    } finally {
      busy.current = false
      setProcessing(false)
    }
  }

  return (
    <section
      className="assistant-card mt-3 space-y-3"
      aria-label={names[action.kind]}
    >
      <h3 ref={heading} tabIndex={-1} className="assistant-card-heading">
        {names[action.kind]}
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {action.before && (
          <div>
            {action.after && <p className="mb-1 font-medium">Сейчас</p>}
            <Details values={action.before} />
          </div>
        )}
        {action.after && (
          <div>
            {action.before && (
              <p className="mb-1 font-medium">После подтверждения</p>
            )}
            <Details values={action.after} />
          </div>
        )}
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        <span key={status} className="motion-notice inline-block">
          {statuses[status]}
        </span>
      </p>
      {error && status === 'awaiting_confirmation' && (
        <p role="alert">
          Не удалось проверить результат. Повтори запрос с этой карточки.
        </p>
      )}
      {decide &&
        (status === 'awaiting_confirmation' || status === 'processing') && (
          <div className="flex flex-wrap gap-2" aria-busy={processing}>
            <Button
              variant={deletion ? 'destructive' : 'default'}
              aria-disabled={processing || undefined}
              onClick={(event) =>
                void submit(
                  deletion ? 'confirm_delete' : 'confirm',
                  event.currentTarget,
                )
              }
            >
              {deletion ? 'Подтвердить удаление' : 'Подтвердить'}
            </Button>
            <Button
              variant="outline"
              aria-disabled={processing || undefined}
              onClick={(event) => void submit('cancel', event.currentTarget)}
            >
              Отменить
            </Button>
          </div>
        )}
    </section>
  )
}

import { useTranslation } from 'react-i18next'
import { useRef, useState } from 'react'
import { useLanguage } from '@/shared/i18n'
import { taskPriorities } from '@/entities/task'
import type {
  TaskAction,
  TaskActionDecision,
  TaskActionValues,
  TaskProposalChanges,
} from '@/shared/lib/task-action'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { moscowDay, moscowClock } from '@/shared/lib/student-date'
import { parseTaskEditor } from '@/shared/lib/task-values'
import { Input, Select } from '@/shared/ui/fields'
import { Button } from '@/shared/ui/button'

const names = {
  create_task: 'createAction',
  update_task: 'updateAction',
  complete_task: 'completeAction',
  delete_task: 'deleteAction',
} as const
const statuses = {
  awaiting_confirmation: 'awaitingAction',
  processing: 'checkingAction',
  completed: 'actionDone',
  cancelled: 'actionCancelled',
  failed: 'actionFailed',
  expired: 'actionExpired',
} as const
const deadline = (locale: string) => new Intl.DateTimeFormat(locale, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Moscow',
})

const prioritiesByLanguage = (language: 'ru' | 'en') => language === 'en' ? { high: 'High', normal: 'Normal', low: 'Low' } : taskPriorities

function Details({ values }: { values: TaskActionValues }) {
  const { t: releaseT } = useTranslation('releaseUi')
  const { language, locale } = useLanguage()
  const priorities = prioritiesByLanguage(language)
  return (
    <dl className="space-y-1 text-sm">
      <div>
        <dt className="inline text-muted-foreground">{releaseT("taskTitle")}{' '}</dt>
        <dd className="inline wrap-anywhere">{values.title}</dd>
      </div>
      <div>
        <dt className="inline text-muted-foreground">{releaseT("deadline")}{' '}</dt>
        <dd className="inline">
          {values.dueAt
            ? deadline(locale).format(new Date(values.dueAt)) + (language === 'en' ? ' (Moscow)' : ' (МСК)')
            : releaseT("noDue")}
        </dd>
      </div>
      <div>
        <dt className="inline text-muted-foreground">{releaseT("priority")}{' '}</dt>
        <dd className="inline">{priorities[values.priority]}</dd>
      </div>
      <div>
        <dt className="inline text-muted-foreground">{releaseT("status")}{' '}</dt>
        <dd className="inline">
          {values.status === 'completed' ? releaseT("completed") : releaseT("active")}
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
  decide?: (
    decision: TaskActionDecision,
    revised?: TaskProposalChanges,
  ) => Promise<TaskAction>
}) {
  const { t: releaseT } = useTranslation('releaseUi')
  const { language } = useLanguage()
  const now = useMinuteClock()
  const busy = useRef(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const [processing, setProcessing] = useState(false)
  const [result, setResult] = useState<TaskAction>()
  const [error, setError] = useState(false)
  const [editing, setEditing] = useState(false)
  const [validation, setValidation] = useState('')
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
  const after = result?.after ?? action.after

  async function submit(
    decision: TaskActionDecision,
    trigger: HTMLElement,
    revised?: TaskProposalChanges,
  ) {
    if (busy.current || status !== 'awaiting_confirmation' || !decide) return
    busy.current = true
    setProcessing(true)
    setError(false)
    try {
      const outcome = await decide(decision, revised)
      if (document.activeElement === trigger)
        heading.current?.focus({ preventScroll: true })
      setResult(outcome)
      setEditing(false)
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
      aria-label={releaseT(names[action.kind])}
    >
      <h3 ref={heading} tabIndex={-1} className="assistant-card-heading">
        {releaseT(names[action.kind])}
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        {action.before && (
          <div>
            {action.after && <p className="mb-1 font-medium">{releaseT("current")}</p>}
            <Details values={action.before} />
          </div>
        )}
        {after && (
          <div>
            {action.before && (
              <p className="mb-1 font-medium">{releaseT("afterConfirm")}</p>
            )}
            <Details values={after} />
          </div>
        )}
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        <span key={status} className="motion-notice inline-block">
          {releaseT(statuses[status])}
        </span>
      </p>
      {error && status === 'awaiting_confirmation' && (
        <p role="alert">{releaseT("actionError")}</p>
      )}
      {editing &&
        action.after &&
        (status === 'awaiting_confirmation' || status === 'processing') && (
          <form
            className="grid gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const form = new FormData(event.currentTarget)
              const edited = parseTaskEditor({
                title: form.get('title'),
                description: '',
                priority: form.get('priority'),
                date: form.get('date'),
                clock: form.get('clock') || '23:59',
              })
              if ('error' in edited) {
                setValidation(edited.error ?? '')
                return
              }
              setValidation('')
              void submit('confirm', document.activeElement as HTMLElement, {
                title: edited.draft.title,
                dueAt: edited.draft.due_at,
                priority: edited.draft.priority,
              })
            }}
          >
            <fieldset disabled={processing} className="grid gap-2 min-w-0">
              <label className="grid gap-1">{releaseT("taskTitle")}<Input
                  name="title"
                  defaultValue={action.after.title}
                  maxLength={240}
                  required
                  autoFocus
                />
              </label>
              <label className="grid gap-1">{releaseT("moscowDate")}<Input
                  type="date"
                  name="date"
                  defaultValue={
                    action.after.dueAt
                      ? moscowDay(new Date(action.after.dueAt))
                      : ''
                  }
                />
              </label>
              <label className="grid gap-1">{releaseT("moscowTime")}<Input
                  type="time"
                  name="clock"
                  defaultValue={
                    action.after.dueAt ? moscowClock(action.after.dueAt) : ''
                  }
                />
              </label>
              <label className="grid gap-1">{releaseT("priority")}<Select name="priority" defaultValue={action.after.priority}>
                  {Object.entries(prioritiesByLanguage(language)).map(([value, name]) => (
                    <option key={value} value={value}>
                      {name}
                    </option>
                  ))}
                </Select>
              </label>
              {validation && <p role="alert">{validation}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="submit">{releaseT("confirmChanges")}</Button>
                <Button variant="ghost" onClick={() => setEditing(false)}>{releaseT("backProposal")}</Button>
              </div>
            </fieldset>
          </form>
        )}
      {decide &&
        !editing &&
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
              {deletion ? releaseT("confirmDelete") : releaseT("confirm")}
            </Button>
            {action.editable && action.after && (
              <Button
                variant="outline"
                aria-disabled={processing || undefined}
                onClick={() => {
                  if (!busy.current) setEditing(true)
                }}
              >{releaseT("editProposal")}</Button>
            )}
            <Button
              variant="outline"
              aria-disabled={processing || undefined}
              onClick={(event) => void submit('cancel', event.currentTarget)}
            >{releaseT("discard")}</Button>
          </div>
        )}
    </section>
  )
}

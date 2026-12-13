import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { isDocumentExpiryTask, parseDocumentExpiryTask } from '@/shared/lib/document-expiry-task'
import { readTaskView } from '@/shared/lib/task-view-link'
import { readInternationalTaskTemplate } from '@/shared/lib/international-task-template'
import { international } from '@/shared/i18n/international'
import { AdaptivePanel } from '@/shared/ui/adaptive-panel'
import { useLanguage } from '@/shared/i18n'
import { useBlockAppUpdate } from '@/shared/lib/update-safety'
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth'
import { inboxKey } from '@/entities/notification'
import {
  defaultStudyPlanFilters,
  filtersForTaskView,
  makeStudyPlan,
  refreshTasks,
  taskApi,
  taskPriorities,
  tasksQuery,
  type StudentTask,
  type TaskDraft,
  type TaskPriority,
  type StudyPlanFilters,
} from '@/entities/task'
import { StudyCalendar } from '@/features/study-calendar'
import { TaskFilters } from '@/widgets/study-plan'
import type { ScheduleSelection } from '@/entities/schedule'
import { moscowDay } from '@/shared/lib/student-date'
import { validTimestamp } from '@/shared/lib/data-validation'
import {
  parseTaskEditor,
  readTaskTitle,
  taskTitleLimit,
  taskDescriptionLimit,
} from '@/shared/lib/task-values'
import { useMinuteClock } from '@/shared/lib/use-minute-clock'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import {
  isTemporaryQueryError,
  queryErrorMessage,
  readableQueryData,
} from '@/shared/api/query-errors'
import { Button, IconButton } from '@/shared/ui/button'
import { Input, Select, Textarea } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { PageHeader } from '@/shared/ui/page-heading'
import { Badge, Card } from '@/shared/ui/surfaces'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { EmptyState, ErrorState } from '@/shared/ui/states'

const taskFieldErrors = { title: 'taskTitleError', description: 'taskDescriptionError', priority: 'taskPriorityError', 'due-time': 'taskDateError' } as const
const priorityKeys = { low: 'taskLow', normal: 'taskNormal', high: 'taskHigh' } as const
const groupKeys = { overdue: 'taskGroupOverdue', today: 'taskToday', tomorrow: 'taskTomorrow', upcoming: 'taskUpcoming', undated: 'taskUndated', completed: 'taskGroupDone' } as const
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
  initialTitle,
  documentExpiry = false,
  owner,
  selection,
  today,
  busy,
  submitBlocked,
  cancel,
  save,
}: {
  task?: StudentTask
  initialTitle?: string
  documentExpiry?: boolean
  owner: string
  selection?: ScheduleSelection
  today: string
  busy: boolean
  submitBlocked: boolean
  cancel: () => void
  save: (draft: TaskDraft) => void
}) {
  const { t } = useTranslation()
  const { t: intlT } = useTranslation('international')
  const [error, setError] = useState<{ field: keyof typeof taskFieldErrors; error: string | true }>()
  const errorId = useId()
  const fieldState = (
    field: 'title' | 'description' | 'priority' | 'due-time',
  ) => ({
    'aria-invalid': error?.field === field || undefined,
    'aria-describedby': error?.field === field ? errorId : undefined,
  })
  const initialDue = validTimestamp(task?.due_at)
    ? editDisplay.format(new Date(task.due_at))
    : ''
  const [dueDate, setDueDate] = useState(initialDue.slice(0, 10))
  const name = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    // The edit action may come from a modal; focus after it closes.
    const frame = requestAnimationFrame(() => {
      name.current?.focus({ preventScroll: true })
      name.current?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || submitBlocked) return
    setError(undefined)
    const values = new FormData(event.currentTarget)
    const parsed = documentExpiry
      ? parseDocumentExpiryTask(values.get('title'), dueDate, values.get('priority'))
      : parseTaskEditor({
      title: values.get('title'),
      description: values.get('description'),
      date: dueDate,
      clock: values.get('due-time'),
      priority: values.get('priority'),
    }, { previousDue: task?.due_at })
    if (!parsed.draft) {
      setError(parsed)
      event.currentTarget
        .querySelector<HTMLElement>('[name="' + parsed.field + '"]')
        ?.focus()
      return
    }
    save(parsed.draft)
  }
  return (
    <Card className="motion-reveal mb-5 max-w-2xl">
      <h2 className="mb-4 text-h3 font-semibold">
        {documentExpiry ? intlT('trackDocument') : task ? t('taskEdit') : t('taskNew')}
      </h2>
      {error && (
        <p id={errorId} role="alert" className="mb-3 text-destructive">
          {error.error === 'deadline_past' ? t('taskDeadlinePast') :
            documentExpiry && error.field === 'title' ? intlT('documentNameError') :
            documentExpiry && error.field === 'due-time' ? intlT('documentExpiryError') : t(taskFieldErrors[error.field])}
        </p>
      )}
      {documentExpiry && <p className="mb-3 text-sm text-muted-foreground">{intlT('documentPrivacy')}</p>}
      <form noValidate onChange={() => setError(undefined)} onSubmit={submit}>
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          <label className="grid gap-1">
            {documentExpiry ? intlT('documentName') : t('taskTitle')}
            <Input
              ref={name}
              name="title"
              required
              {...fieldState('title')}
              maxLength={taskTitleLimit * 2}
              defaultValue={task?.title ?? initialTitle}
            />
          </label>
          {!documentExpiry && <label className="grid gap-1">
            {t('taskDescription')}
            <Textarea
              name="description"
              {...fieldState('description')}
              maxLength={taskDescriptionLimit * 2}
              rows={3}
              defaultValue={task?.description ?? ''}
            />
          </label>}
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <div className="grid min-w-0 gap-1">
              <span className="text-sm font-medium">{documentExpiry ? intlT('documentExpiry') : t('taskDue')}</span>
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                <StudyCalendar
                  owner={owner}
                  selection={selection}
                  today={today}
                  value={dueDate || undefined}
                  onChange={(date) => {
                    setDueDate(date)
                    setError(undefined)
                  }}
                  label={documentExpiry ? intlT('documentExpiry') : t('taskChooseDue')}
                />
                {dueDate && (
                  <IconButton
                    aria-label={t('taskClearDue')}
                    onClick={() => setDueDate('')}
                  >
                    <Icon name="close" />
                  </IconButton>
                )}
              </div>
              {dueDate && !documentExpiry && (
                <Input
                  aria-label={t('taskDueTime')}
                  name="due-time"
                  type="time"
                  {...fieldState('due-time')}
                  required
                  defaultValue={initialDue.slice(11, 16)}
                />
              )}
            </div>
            <label className="grid gap-1">
              {t('taskPriority')}
              <Select
                {...fieldState('priority')}
                name="priority"
                defaultValue={task?.priority ?? 'normal'}
              >
                {Object.keys(taskPriorities).map((value) => (
                  <option key={value} value={value}>
                    {t(priorityKeys[value as TaskPriority])}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy} disabled={submitBlocked}>
              {busy ? t('taskSaving') : t('taskSave')}
            </Button>
            <Button variant="ghost" onClick={cancel}>
              {t('taskCancel')}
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
  const { t } = useTranslation()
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
        {t('taskDeleteConfirm')}
      </h2>
      <p className="mt-2 wrap-anywhere">{lastTitle}</p>
      {failed && (
        <p role="alert" className="text-destructive">
          {t('taskDeleteFailed')}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" autoFocus disabled={busy} onClick={onClose}>
          {t('taskCancel')}
        </Button>
        <Button variant="destructive" disabled={busy} onClick={onConfirm}>
          {t('taskDelete')}
        </Button>
      </div>
    </MotionDialog>
  )
}

export default function TasksPage() {
  const { t } = useTranslation()
  const { language } = useLanguage()
  const { user, profile } = useAuth()
  const owner = user?.id ?? ''
  const selection = profile?.group_id
    ? {
        groupId: profile.group_id,
        subgroupId: profile.subgroup_id ?? undefined,
      }
    : undefined
  const cache = useQueryClient()
  const query = useQuery({ ...tasksQuery(owner), enabled: Boolean(owner) })
  const [params, setParams] = useSearchParams()
  const { state, pathname, search } = useLocation()
  const navigate = useNavigate()
  const prepTitle = owner && state?.studyOwner === owner ? readTaskTitle(state.prepTaskTitle) : null
  const view = readTaskView(params.get('view'))
  const [customFilters, setCustomFilters] = useState(defaultStudyPlanFilters)
  const filters = view ? filtersForTaskView(view) : customFilters
  function setFilters(next: StudyPlanFilters) {
    setCustomFilters(next)
    const preset = next.priority === 'all' && !next.search
      ? next.deadline === 'all'
        ? readTaskView(next.status)
        : next.status === 'active' ? readTaskView(next.deadline) : undefined
      : undefined
    if (params.get('view') !== (preset ?? null)) setParams((current) => {
      const updated = new URLSearchParams(current)
      if (preset) updated.set('view', preset)
      else updated.delete('view')
      return updated
    }, { replace: true })
  }
  const template = readInternationalTaskTemplate(params.get('template'))
  const [editor, setEditor] = useState<StudentTask | 'new' | null>(null)
  const edit = editor ?? (template || prepTitle ? 'new' : null)
  function setEdit(next: StudentTask | 'new' | null) {
    setEditor(next)
    if (prepTitle) void navigate(pathname + search, { replace: true, state: null })
    if (params.has('template')) setParams((current) => {
      const updated = new URLSearchParams(current)
      updated.delete('template')
      return updated
    }, { replace: true })
  }
  const [remove, setRemove] = useState<StudentTask | null>(null)
  const now = useMinuteClock()
  const mutationLock = useRef(false)
  const [checkingCreate, setCheckingCreate] = useState(false)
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
        void refreshTasks(cache, owner)
      }
    },
    onSettled() {
      mutationLock.current = false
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
  useBlockAppUpdate(Boolean(edit || remove) || action.isPending)
  const tasks = readableQueryData(query)
  const uncertainCreate =
    action.variables?.type === 'save' &&
    !action.variables.id &&
    isTemporaryQueryError(action.error)
  function runAction(cmd: Action) {
    if (mutationLock.current || uncertainCreate) return
    mutationLock.current = true
    action.mutate(cmd)
  }
  async function checkCreate() {
    if (checkingCreate) return
    setCheckingCreate(true)
    try {
      const refreshed = await query.refetch()
      if (refreshed.isSuccess) action.reset()
    } finally {
      setCheckingCreate(false)
    }
  }
  const { counts, groups } = makeStudyPlan(tasks ?? [], filters, now)
  const filtered =
    filters.status !== 'all' ||
    filters.deadline !== 'all' ||
    filters.priority !== 'all' ||
    Boolean(filters.search.trim())
  return (
    <>
      <PageHeader
        title={t('taskMine')}
        action={
          <Button
            disabled={action.isPending || uncertainCreate}
            onClick={() => {
              action.reset()
              setEdit('new')
            }}
          >
            <Icon name="tasks" /> {t('taskNew')}
          </Button>
        }
      />
      {action.isError && !remove && (
        <div className="mb-4">
          <ErrorState
            message={
              uncertainCreate
                ? t('taskUncertain')
                : t('taskChangeFailed')
            }
            retry={
              uncertainCreate
                ? undefined
                : () => {
                    if (action.variables) runAction(action.variables)
                  }
            }
          />
          {uncertainCreate && (
            <Button
              className="mt-2"
              variant="outline"
              loading={checkingCreate}
              onClick={() => void checkCreate()}
            >
              {t('taskCheckList')}
            </Button>
          )}
        </div>
      )}
      {edit && (
        <TaskEditor
          key={edit === 'new' ? template ?? prepTitle ?? 'new' : edit.id}
          task={edit === 'new' ? undefined : edit}
          initialTitle={edit === 'new' ? (template && template !== 'document-expiry' ? international[language][`${template}Task`] : prepTitle ?? undefined) : undefined}
          documentExpiry={edit === 'new' ? template === 'document-expiry' : isDocumentExpiryTask(edit)}
          owner={owner}
          selection={selection}
          today={moscowDay(new Date(now))}
          busy={action.isPending}
          submitBlocked={uncertainCreate || checkingCreate}
          cancel={() => setEdit(null)}
          save={(draft) =>
            runAction({
              type: 'save',
              draft,
              id: edit === 'new' ? undefined : edit.id,
            })
          }
        />
      )}
      {query.isPending ? (
        <SkeletonStatus
          label={t('taskLoadingSummary')}
          className="mb-4 grid max-w-3xl grid-cols-3 gap-2"
        >
          {[0, 1, 2].map((index) => (
            <Skeleton className="h-20 rounded-xl" key={index} />
          ))}
        </SkeletonStatus>
      ) : (
        tasks && (
          <dl
            aria-label={t('taskSummary')}
            className="mb-4 grid max-w-3xl grid-cols-3 gap-2"
          >
            {(
              [
                [t('taskCountActive'), counts.active],
                [t('taskCountOverdue'), counts.overdue],
                [t('taskCountDone'), counts.completed],
              ] as const
            ).map(([label, count]) => (
              <div key={label} className="flex min-w-0 flex-col-reverse gap-1 rounded-xl border border-border bg-surface p-2.5 sm:p-4">
                <dt className="text-xs text-muted-foreground wrap-anywhere">
                  {label}
                </dt>
                <dd
                  className={
                    'text-xl font-semibold tabular-nums ' +
                    (label === t('taskCountOverdue') && count ? 'text-destructive' : '')
                  }
                >
                  {count}
                </dd>
              </div>
            ))}
          </dl>
        )
      )}
      <div role="group" aria-label={t('taskQuickViews')}
        className="mb-3 grid max-w-3xl grid-cols-2 gap-1 rounded-xl bg-muted p-1 sm:grid-cols-4">
        {([
          ['active', 'taskCountActive'],
          ['overdue', 'taskGroupOverdue'],
          ['completed', 'taskGroupDone'],
          ['all', 'taskAll'],
        ] as const).map(([status, label]) => (
          <Button key={status} appearance="content" aria-pressed={filters.status === status}
            className={'min-h-11 min-w-0 rounded-lg px-1 py-2 text-center text-xs font-semibold wrap-anywhere sm:text-sm ' +
              (filters.status === status ? 'bg-surface text-accent-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            onClick={() => setFilters({ ...filters, status, deadline: 'all' })}>
            {t(label)}
          </Button>
        ))}
      </div>
      <TaskFilters value={filters} onChange={setFilters} />
      {query.isPending && (
        <SkeletonStatus
          label={t('taskLoading')}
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
          message={queryErrorMessage(
            query.error,
            t('taskLoadFailed'),
            Boolean(tasks?.length),
            language,
          )}
          retry={() => void query.refetch()}
        />
      )}
      {!query.isError && tasks && !groups.length && (
        <EmptyState
          icon="tasks"
          title={tasks.length ? t('taskNoResults') : t('taskEmpty')}
          description={
            tasks.length
              ? t('taskNoResultsHint')
              : t('taskEmptyHint')
          }
          action={
            filtered && (
              <Button
                variant="outline"
                onClick={() => setFilters(defaultStudyPlanFilters)}
              >
                {t('taskResetFilters')}
              </Button>
            )
          }
        />
      )}
      {groups.length > 0 && (
        <div className="motion-reveal grid max-w-3xl gap-4">
          {groups.map((group) => (
            <section key={group.id} aria-labelledby={'task-group-' + group.id}>
              <h2
                id={'task-group-' + group.id}
                className={'mb-2 text-sm font-semibold ' + (group.id === 'overdue' ? 'text-destructive' : 'text-foreground')}
              >
                {t(groupKeys[group.id])} <span className="ml-1 font-normal text-muted-foreground tabular-nums">{group.tasks.length}</span>
              </h2>
              <ul className="grid gap-2">
                {group.tasks.map((task) => (
                  <li key={task.id}>
                    <TaskCard
                      task={task}
                      overdue={group.id === 'overdue'}
                      busy={action.isPending || uncertainCreate}
                      onStatus={() => runAction({ type: 'status', task })}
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
          if (remove) runAction({ type: 'remove', id: remove.id })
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
  const { t } = useTranslation()
  const { locale } = useLanguage()
  const dateDisplay = new Intl.DateTimeFormat(locale, { timeZone: 'Europe/Moscow', dateStyle: 'medium', timeStyle: 'short' })
  const completed = task.status === 'completed'
  const anchor = useRef<HTMLButtonElement>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuId = useId()
  return (
    <Card className={'flex min-w-0 items-start gap-1.5 p-2.5 sm:gap-3 sm:p-4 ' + (overdue ? 'border-destructive/45 border-s-4' : '')}>
      <IconButton
        aria-label={completed ? t('taskReopen') : t('taskComplete')}
        disabled={busy}
        className={completed ? 'text-success' : overdue ? 'text-destructive' : 'text-accent-foreground'}
        onClick={onStatus}>
        {completed ? <Icon name="check" className="size-6" /> : <span aria-hidden="true" className="size-5 rounded-full border-2 border-current" />}
      </IconButton>
      <div className="grid min-w-0 flex-1 gap-2 py-2">
        <h3 className="font-semibold leading-snug wrap-anywhere">{task.title}</h3>
        {task.description && !isDocumentExpiryTask(task) && <p className="text-sm whitespace-pre-wrap text-muted-foreground wrap-anywhere">{task.description}</p>}
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs">
          {task.due_at && Number.isFinite(Date.parse(task.due_at)) ? (
            <time dateTime={task.due_at} className={'inline-flex min-w-0 max-w-full items-center gap-1 tabular-nums wrap-anywhere ' + (overdue ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
              <Icon name="history" className="size-4" /> {dateDisplay.format(new Date(task.due_at))} {t('taskMoscow')}
            </time>
          ) : <span className="text-muted-foreground">{t('taskUndated')}</span>}
          {task.priority !== 'normal' && <Badge tone={task.priority === 'high' ? 'warning' : 'neutral'}>{t(priorityKeys[task.priority as TaskPriority] ?? priorityKeys.normal)} {t('taskPrioritySuffix')}</Badge>}
        </div>
      </div>
      <IconButton ref={anchor} aria-label={t('taskActions')} aria-haspopup="dialog" aria-expanded={menuOpen} aria-controls={menuId} disabled={busy} onClick={() => setMenuOpen(true)}>
        <Icon name="more" />
      </IconButton>
      <AdaptivePanel id={menuId} open={menuOpen} onClose={() => setMenuOpen(false)} title={t('taskActions')} anchor={anchor}>
        {menuOpen && (
          <div className="grid gap-2">
            <Button variant="outline" disabled={busy} onClick={() => { setMenuOpen(false); onEdit() }}><Icon name="pen" /> {t('taskEdit')}</Button>
            <Button variant="ghost" className="text-destructive" disabled={busy} onClick={() => { setMenuOpen(false); onRemove() }}><Icon name="trash" /> {t('taskDelete')}</Button>
          </div>
        )}
      </AdaptivePanel>
    </Card>
  )
}

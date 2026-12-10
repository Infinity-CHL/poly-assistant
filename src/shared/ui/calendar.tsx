import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import {
  calendarMonth,
  calendarWeeks,
  shiftCalendarMonth,
} from '@/shared/lib/calendar-month'
import {
  addCalendarDays,
  isoWeekday,
  parseCalendarDate,
} from '@/shared/lib/moscow-date'
import { cn } from '@/shared/lib/utils'
import { AdaptivePanel } from './adaptive-panel'
import { Button, IconButton } from './button'
import { Select } from './fields'
import { Icon } from './icon'

export type CalendarMark = 'lesson' | 'exam' | 'deadline'
const markKeys = { lesson: 'calendarLessons', exam: 'calendarExams', deadline: 'calendarDeadlines' } as const
const marks = {
  lesson: 'bg-schedule-foreground',
  exam: 'bg-warning',
  deadline: 'bg-tasks-foreground',
}
export function Calendar({
  value,
  today,
  onChange,
  onMonth,
  indicators,
  label: customLabel,
  compact = false,
}: {
  value?: string
  today: string
  onChange: (day: string) => void
  onMonth?: (month: string | null) => void
  indicators?: ReadonlyMap<string, ReadonlySet<CalendarMark>>
  label?: string
  compact?: boolean
}) {
  const { t } = useTranslation()
  const { language, locale } = useLanguage()
  const label = customLabel ?? t('calendarChoose')
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' })
  const shortFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeZone: 'UTC' })
  const monthFormat = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' })
  const week = language === 'en' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
  const id = useId()
  const anchor = useRef<HTMLButtonElement>(null)
  const initialDay = useRef(value ?? today)
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(value ?? today)
  const month = calendarMonth(cursor)
  const formattedValue = value
    ? shortFormat.format(parseCalendarDate(value))
    : ''
  const year = Number(month.slice(0, 4))
  const todayYear = Number(today.slice(0, 4))
  const minYear = Math.min(todayYear - 100, year)
  const maxYear = Math.max(todayYear + 100, year)

  useLayoutEffect(() => {
    if (open) document.getElementById(id + '-' + initialDay.current)?.focus()
  }, [open, id])

  function show() {
    const day = value ?? today
    initialDay.current = day
    setCursor(day)
    setOpen(true)
    onMonth?.(calendarMonth(day))
  }
  function view(day: string) {
    setCursor(day)
    if (month !== calendarMonth(day)) onMonth?.(calendarMonth(day))
  }
  function close() {
    setOpen(false)
    onMonth?.(null)
  }
  function select(day: string) {
    onChange(day)
    close()
  }
  function move(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: 1 - isoWeekday(day),
      End: 7 - isoWeekday(day),
    }
    const offset = offsets[event.key]
    const direction =
      event.key === 'PageDown' ? 1 : event.key === 'PageUp' ? -1 : 0
    if (offset === undefined && !direction) return
    event.preventDefault()
    const next = direction
      ? shiftCalendarMonth(day, direction * (event.shiftKey ? 12 : 1))
      : addCalendarDays(day, offset!)
    view(next)
    requestAnimationFrame(() =>
      document.getElementById(id + '-' + next)?.focus(),
    )
  }
  const visibleMarks = new Set(
    calendarWeeks(month).flatMap((days) =>
      days.flatMap((day) => [...(indicators?.get(day) ?? [])]),
    ),
  )

  return (
    <>
      {compact ? (
        <IconButton
          ref={anchor}
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={id}
          variant="outline"
          onClick={show}
        >
          <Icon name="schedule" />
        </IconButton>
      ) : (
        <Button
          ref={anchor}
          variant="outline"
          aria-label={formattedValue ? label + ': ' + formattedValue : label}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={id}
          className="max-w-full whitespace-normal text-left"
          onClick={show}
        >
          <Icon name="schedule" /> {formattedValue || label}
        </Button>
      )}
      <AdaptivePanel
        id={id}
        open={open}
        onClose={close}
        title={t('calendarTitle')}
        anchor={anchor}
      >
        <div className="mt-2 grid gap-2">
          <div className="grid min-w-0 grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_auto] items-center gap-1">
            <IconButton
              aria-label={t('calendarPrevious')}
              onClick={() => view(shiftCalendarMonth(cursor, -1))}
            >
              <Icon name="left" />
            </IconButton>
            <Select
              aria-label={t('calendarMonth')}
              className="px-1 capitalize"
              value={month.slice(5, 7)}
              onChange={(event) =>
                view(
                  shiftCalendarMonth(
                    cursor,
                    Number(event.currentTarget.value) -
                      Number(month.slice(5, 7)),
                  ),
                )
              }
            >
              {Array.from({ length: 12 }, (_, index) => {
                const code = String(index + 1).padStart(2, '0')
                return (
                  <option key={code} value={code}>
                    {monthFormat.format(Date.UTC(2020, index, 1))}
                  </option>
                )
              })}
            </Select>
            <Select
              aria-label={t('calendarYear')}
              className="px-1"
              value={year}
              onChange={(event) =>
                view(
                  shiftCalendarMonth(
                    cursor,
                    (Number(event.currentTarget.value) - year) * 12,
                  ),
                )
              }
            >
              {Array.from(
                { length: maxYear - minYear + 1 },
                (_, index) => minYear + index,
              ).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
            <IconButton
              aria-label={t('calendarNext')}
              onClick={() => view(shiftCalendarMonth(cursor, 1))}
            >
              <Icon name="right" />
            </IconButton>
          </div>
          <table
            role="grid"
            aria-label={t('calendarDays')}
            className="w-full table-fixed text-center text-xs"
          >
            <thead>
              <tr>
                {week.map((label) => (
                  <th
                    key={label}
                    scope="col"
                    className="pb-1 font-medium text-muted-foreground"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {calendarWeeks(month).map((days) => (
                <tr key={days[0]}>
                  {days.map((day) => {
                    const set = [...(indicators?.get(day) ?? [])]
                    return (
                      <td key={day} aria-selected={day === value}>
                        <button
                          type="button"
                          id={id + '-' + day}
                          tabIndex={day === cursor ? 0 : -1}
                          aria-current={day === today ? 'date' : undefined}
                          aria-label={
                            format.format(parseCalendarDate(day)) +
                            (set.length
                              ? '. ' +
                                set.map((kind) => t(markKeys[kind])).join(', ')
                              : '')
                          }
                          className={cn(
                            'inline-grid min-h-11 w-full place-content-center rounded-md leading-none hover:bg-muted',
                            calendarMonth(day) !== month &&
                              'text-muted-foreground',
                            day === value &&
                              'bg-accent font-bold text-accent-foreground',
                            day === today &&
                              'ring-1 ring-inset ring-control-border',
                          )}
                          onKeyDown={(event) => move(event, day)}
                          onClick={() => select(day)}
                        >
                          <span>{Number(day.slice(-2))}</span>
                          <span
                            className="mt-1 flex h-1 justify-center gap-0.5"
                            aria-hidden="true"
                          >
                            {set.map((kind) => (
                              <span
                                key={kind}
                                className={cn(
                                  'size-1 rounded-full',
                                  marks[kind],
                                )}
                              />
                            ))}
                          </span>
                        </button>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            {visibleMarks.size > 0 && (
              <ul className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                {[...visibleMarks].map((kind) => (
                  <li key={kind} className="flex items-center gap-1">
                    <span
                      aria-hidden="true"
                      className={cn('size-1.5 rounded-full', marks[kind])}
                    />
                    {t(markKeys[kind])}
                  </li>
                ))}
              </ul>
            )}
            <Button
              className="ml-auto"
              variant="ghost"
              onClick={() => select(today)}
            >
              {t('taskToday')}
            </Button>
          </div>
        </div>
      </AdaptivePanel>
    </>
  )
}

import { useTranslation } from 'react-i18next'
import { useId, useRef, useState } from 'react'
import {
  defaultStudyPlanFilters,
  type StudyPlanFilters,
} from '@/entities/task'
import { AdaptivePanel } from '@/shared/ui/adaptive-panel'
import { Button, IconButton } from '@/shared/ui/button'
import { SearchInput, Select } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'

const deadlines = { all: 'taskAllDeadlines', overdue: 'taskGroupOverdue', soon: 'taskDueSoon', today: 'taskToday', tomorrow: 'taskTomorrow', upcoming: 'taskUpcoming', undated: 'taskUndated' } as const
const priorities = { low: 'taskLow', normal: 'taskNormal', high: 'taskHigh' } as const

export function TaskFilters({
  value,
  onChange,
}: {
  value: StudyPlanFilters
  onChange: (filters: StudyPlanFilters) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const count = [value.deadline, value.priority].filter(
    (item) => item !== 'all',
  ).length
  const label = count ? t('taskFilterCount', { count }) : t('taskFilters')
  return (
    <div className="mb-4 grid max-w-3xl min-w-0 gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <SearchInput
            aria-label={t('taskSearch')}
            placeholder={t('taskSearch')}
            value={value.search}
            maxLength={240}
            onChange={(event) =>
              onChange({ ...value, search: event.currentTarget.value })
            }
          />
        </div>
        <IconButton
          ref={anchor}
          variant="outline"
          aria-label={label}
          title={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={id}
          className="relative"
          onClick={() => setOpen(true)}
        >
          <Icon name="filter" />
          {count > 0 && (
            <span
              aria-hidden="true"
              className="absolute -end-1 -top-1 grid size-5 place-items-center rounded-full bg-primary text-xs text-primary-foreground"
            >
              {count}
            </span>
          )}
        </IconButton>
      </div>
      {count > 0 && (
        <div className="flex flex-wrap gap-1">
          {value.deadline !== 'all' && (
            <Button variant="secondary" className="px-3 text-xs"
              aria-label={t('taskFilterClear', { filter: t(deadlines[value.deadline]) })}
              onClick={() => onChange({ ...value, deadline: 'all' })}>
              {t(deadlines[value.deadline])} <Icon name="close" className="size-4" />
            </Button>
          )}
          {value.priority !== 'all' && (
            <Button variant="secondary" className="px-3 text-xs"
              aria-label={t('taskFilterClear', { filter: t(priorities[value.priority]) })}
              onClick={() => onChange({ ...value, priority: 'all' })}>
              {t(priorities[value.priority])} <Icon name="close" className="size-4" />
            </Button>
          )}
        </div>
      )}
      <AdaptivePanel
        id={id}
        open={open}
        title={t('taskFilters')}
        onClose={() => setOpen(false)}
        anchor={anchor}
      >
        <div className="mt-2 grid gap-2">
          <label className="grid gap-1 text-sm font-medium">
            {t('taskDeadline')}
            <Select
              aria-label={t('taskDeadline')}
              value={value.deadline}
              onChange={(event) => {
                const deadline = event.currentTarget.value as StudyPlanFilters['deadline']
                onChange({ ...value, deadline,
                  status: deadline === 'overdue' ? 'overdue' : deadline === 'soon' ? 'active' : value.status,
                })
              }}
            >
              {Object.entries(deadlines).map(([key, text]) => (
                <option key={key} value={key}>
                  {t(text)}
                </option>
              ))}
            </Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {t('taskPriority')}
            <Select
              value={value.priority}
              onChange={(event) =>
                onChange({
                  ...value,
                  priority: event.currentTarget
                    .value as StudyPlanFilters['priority'],
                })
              }
            >
              <option value="all">{t('taskAllPriorities')}</option>
              {Object.entries(priorities).map(([key, text]) => (
                <option key={key} value={key}>
                  {t(text)}
                </option>
              ))}
            </Select>
          </label>
          <div className="flex flex-wrap justify-between gap-1">
            <Button
              variant="ghost"
              disabled={!count}
              onClick={() =>
                onChange({ ...defaultStudyPlanFilters, status: value.status, search: value.search })
              }
            >
              {t('taskClearDetails')}
            </Button>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {t('taskDone')}
            </Button>
          </div>
        </div>
      </AdaptivePanel>
    </div>
  )
}

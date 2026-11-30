import { useId, useRef, useState } from 'react'
import {
  defaultStudyPlanFilters,
  taskGroups,
  taskPriorities,
  type StudyPlanFilters,
} from '@/entities/task'
import { AdaptivePanel } from '@/shared/ui/adaptive-panel'
import { Button, IconButton } from '@/shared/ui/button'
import { SearchInput, Select } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'

const statuses = { all: 'Все', active: 'Активные', completed: 'Выполненные' }
const deadlines = {
  all: 'Все сроки',
  overdue: taskGroups.overdue,
  today: taskGroups.today,
  tomorrow: taskGroups.tomorrow,
  upcoming: taskGroups.upcoming,
  undated: taskGroups.undated,
}

export function TaskFilters({
  value,
  onChange,
}: {
  value: StudyPlanFilters
  onChange: (filters: StudyPlanFilters) => void
}) {
  const id = useId()
  const anchor = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const count = [value.status, value.deadline, value.priority].filter(
    (item) => item !== 'all',
  ).length
  const label = count ? 'Фильтры задач, активных: ' + count : 'Фильтры задач'
  return (
    <div className="mb-3 flex max-w-3xl min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1">
        <SearchInput
          aria-label="Поиск по названию"
          placeholder="Поиск по названию"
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
      <AdaptivePanel
        id={id}
        open={open}
        title="Фильтры задач"
        onClose={() => setOpen(false)}
        anchor={anchor}
      >
        <div className="mt-2 grid gap-2">
          <label className="grid gap-1 text-sm font-medium">
            Статус
            <Select
              value={value.status}
              onChange={(event) =>
                onChange({
                  ...value,
                  status: event.currentTarget
                    .value as StudyPlanFilters['status'],
                })
              }
            >
              {Object.entries(statuses).map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Срок
            <Select
              value={value.deadline}
              onChange={(event) =>
                onChange({
                  ...value,
                  deadline: event.currentTarget
                    .value as StudyPlanFilters['deadline'],
                })
              }
            >
              {Object.entries(deadlines).map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Приоритет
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
              <option value="all">Все приоритеты</option>
              {Object.entries(taskPriorities).map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </Select>
          </label>
          <div className="flex flex-wrap justify-between gap-1">
            <Button
              variant="ghost"
              disabled={!count}
              onClick={() =>
                onChange({ ...defaultStudyPlanFilters, search: value.search })
              }
            >
              Сбросить фильтры
            </Button>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Готово
            </Button>
          </div>
        </div>
      </AdaptivePanel>
    </div>
  )
}

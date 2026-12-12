import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import {
  defaultStudyPlanFilters,
  makeStudyPlan,
} from '../../src/entities/task/model/study-plan.ts'
import {
  refreshTasks,
  tasksKey,
} from '../../src/entities/task/model/task-cache.ts'

const now = Date.parse('2026-11-29T21:10:00Z')
const active = (title: string, due_at: string | null, priority = 'normal') => ({
  title,
  due_at,
  priority,
  status: 'pending' as const,
})

const tasks = [
  active('Просрочена вчера', '2026-11-29T20:59:00Z'),
  active('Работа точно к сроку', '2026-11-29T21:10:00Z'),
  active('Сдать отчёт', '2026-11-30T20:59:00Z', 'high'),
  active('Прочитать главу', '2026-11-30T21:00:00Z'),
  active('Подготовить доклад', '2026-12-01T21:00:00Z'),
  active('Выбрать тему', null, 'low'),
  {
    ...active('Прежняя работа', '2026-11-25T08:00:00Z'),
    status: 'completed' as const,
  },
  {
    ...active('Готовый отчёт', '2026-11-30T14:00:00Z', 'high'),
    status: 'completed' as const,
  },
]

test('учебный план группирует сроки по Москве и не помечает выполненные задачи как просроченные', () => {
  const { groups, counts } = makeStudyPlan(tasks, defaultStudyPlanFilters, now)
  assert.deepEqual(
    groups.map((group) => [group.id, group.tasks.length]),
    [
      ['overdue', 2],
      ['today', 1],
      ['tomorrow', 1],
      ['upcoming', 1],
      ['undated', 1],
      ['completed', 2],
    ],
  )
  assert.deepEqual(counts, { active: 4, overdue: 2, completed: 2 })
})

test('фильтры статуса, календарного срока, приоритета и названия пересекаются', () => {
  const result = makeStudyPlan(
    tasks,
    {
      status: 'active',
      deadline: 'today',
      priority: 'high',
      search: '  ОТЧЕТ  ',
    },
    now,
  )
  assert.deepEqual(
    result.groups.map((group) => group.tasks.map((task) => task.title)),
    [['Сдать отчёт']],
  )
  assert.deepEqual(result.counts, { active: 4, overdue: 2, completed: 2 })
  const titles = (filters: Partial<typeof defaultStudyPlanFilters>) =>
    makeStudyPlan(
      tasks,
      { ...defaultStudyPlanFilters, ...filters },
      now,
    ).groups.flatMap((group) => group.tasks.map((task) => task.title))
  assert.deepEqual(titles({ deadline: 'today' }), [
    'Работа точно к сроку',
    'Сдать отчёт',
    'Готовый отчёт',
  ])
  assert.deepEqual(titles({ status: 'completed', deadline: 'overdue' }), [])
  assert.equal(titles({ status: 'active' }).length, 4)
  assert.equal(titles({ status: 'overdue' }).length, 2)
  assert.deepEqual(titles({ deadline: 'undated', priority: 'low' }), [
    'Выбрать тему',
  ])
})

test('инвалидация после действий чата обновляет учебный план и главную по общему ключу владельца', async () => {
  const cache = new QueryClient()
  const owner = 'student'
  const other = 'another-student'
  let saved: typeof tasks = []
  let loads = 0
  const query = {
    queryKey: tasksKey(owner),
    staleTime: Infinity,
    async queryFn() {
      loads += 1
      return saved
    },
  }
  cache.setQueryData(tasksKey(owner), saved)
  cache.setQueryData(tasksKey(other), tasks)
  const planner = new QueryObserver(cache, {
    ...query,
    select: (value) => makeStudyPlan(value, defaultStudyPlanFilters, now),
  })
  const home = new QueryObserver(cache, {
    ...query,
    select: (value) => value.filter((task) => task.status === 'pending').length,
  })
  const unsubscribePlanner = planner.subscribe(() => undefined)
  const unsubscribeHome = home.subscribe(() => undefined)
  try {
    for (const [snapshot, activeCount, title] of [
      [[active('Создана', null)], 1, 'Создана'],
      [[active('Переименована', null)], 1, 'Переименована'],
      [
        [{ ...active('Переименована', null), status: 'completed' as const }],
        0,
        'Переименована',
      ],
      [[], 0, undefined],
    ] as const) {
      saved = [...snapshot]
      await refreshTasks(cache, owner)
      assert.equal(home.getCurrentResult().data, activeCount)
      assert.equal(
        planner.getCurrentResult().data?.groups[0]?.tasks[0]?.title,
        title,
      )
    }
    assert.equal(loads, 4)
    assert.equal(cache.getQueryData(tasksKey(other)), tasks)
  } finally {
    unsubscribePlanner()
    unsubscribeHome()
    cache.clear()
  }
})

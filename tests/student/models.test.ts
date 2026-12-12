import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filterGroups, matchesGroup } from '../../src/entities/schedule/model/group-search.ts'
import { matchesDocument } from '../../src/entities/knowledge/model/search.ts'
import {
  campusCodeForRoom,
  campusLocation,
  campusMatches,
} from '../../src/entities/campus/model/campus.ts'
import {
  matchesTaskFilter,
  nearestDeadlines,
} from '../../src/entities/task/model/task.ts'
import { summarizeCoverage } from '../../src/widgets/schedule/model/coverage.ts'

test('group search preserves Cyrillic and normalizes the dash', () => {
  assert.equal(matchesGroup('26А-321', 'а–32'), true)
  assert.equal(matchesGroup('26А-321', '26а-321'), true)
  assert.equal(matchesGroup('26А-321', '26К'), false)
})
test('knowledge search finds titles, keywords, and paraphrases even with punctuation', () => {
  const doc = {
    title: 'Восстановление пропуска',
    question: 'Что делать с пропуском?',
    keywords: ['дубликат'],
    alternative_questions: ['Потерял карточку студента'],
  }
  assert.equal(matchesDocument(doc, 'карточку, потерял'), true)
  assert.equal(matchesDocument(doc, 'дубликат пропуска'), true)
  assert.equal(matchesDocument(doc, '!'), false)
  assert.equal(matchesDocument(doc, 'дубликат справки'), false)
})
test('campus prefixes are recognized only in room codes and map links preserve the official address', () => {
  assert.equal(campusCodeForRoom('ав5307'), 'av')
  assert.equal(campusCodeForRoom('ПК-506'), 'pk')
  assert.equal(campusCodeForRoom('Спортзал'), undefined)
  assert.equal(campusMatches('Большая Семёновская, 38', 'семеновская 38'), true)
  const address = 'Москва, ул. Прянишникова, 2А'
  const map = new URL(campusLocation(address))
  assert.equal(map.origin, 'https://yandex.ru')
  assert.equal(map.pathname, '/maps/')
  assert.equal(map.searchParams.get('text'), address)
  const routeLink = campusLocation(address, true)
  assert(routeLink)
  const route = new URL(routeLink)
  assert.equal(route.origin, map.origin)
  assert.equal(route.searchParams.get('mode'), 'routes')
  assert.equal(route.searchParams.get('rtext'), '~55.833312,37.544148')
  assert.equal(route.searchParams.get('rtt'), 'mt')
  assert.equal(campusLocation('Москва, неизвестный корпус', true), undefined)
})
test('overdue requires an active task and reached deadline', () => {
  const now = Date.parse('2026-11-28T12:00:00Z')
  const pending = { status: 'pending' as const, due_at: '2026-11-28T12:00:00Z' }
  assert.equal(matchesTaskFilter(pending, 'overdue', now), true)
  assert.equal(
    matchesTaskFilter({ ...pending, status: 'completed' }, 'overdue', now),
    false,
  )
  assert.equal(
    matchesTaskFilter({ ...pending, due_at: null }, 'overdue', now),
    false,
  )
})
test('weekly coverage allows adjoining intervals and exposes a gap', () => {
  const slice = (
    period_start: string,
    period_end: string,
    last_synced_at = '2026-11-28T12:00:00Z',
  ) => ({ period_start, period_end, last_synced_at })
  const first = slice('2026-11-20', '2026-11-25', '2026-11-27T12:00:00Z')
  const last = slice('2026-11-25', '2026-12-01')
  assert.deepEqual(
    summarizeCoverage([last, first], '2026-11-23', '2026-11-30'),
    {
      complete: true,
      oldestSync: first.last_synced_at,
      latestChange: undefined,
    },
  )
  assert.equal(
    summarizeCoverage(
      [first, slice('2026-11-26', '2026-11-30')],
      '2026-11-23',
      '2026-11-30',
    ).complete,
    false,
  )
})

test('dashboard deadlines include dated active tasks and exclude completed or undated tasks', () => {
  const pending = { status: 'pending' as const }
  const early = { ...pending, due_at: '2026-11-28T12:00:00Z' }
  const late = { ...pending, due_at: '2026-11-30T12:00:00Z' }
  assert.deepEqual(
    nearestDeadlines([
      late,
      { ...pending, due_at: null },
      early,
      { status: 'completed', due_at: '2026-11-27T12:00:00Z' },
    ]),
    [early, late],
  )
})

test('coverage keeps last change separate from last successful check', () => {
  const result = summarizeCoverage(
    [
      {
        period_start: '2026-12-01',
        period_end: '2026-12-08',
        last_synced_at: '2026-12-06T03:00:00Z',
        last_changed_at: '2026-12-01T03:00:00Z',
      },
    ],
    '2026-12-02',
    '2026-12-03',
  )
  assert.equal(result.latestChange, '2026-12-01T03:00:00Z')
  assert.equal(result.oldestSync, '2026-12-06T03:00:00Z')
})

test('group lookup prefers canonical exact matches and preserves actual collisions', () => {
  const groups = [{ code: '261-322' }, { code: '1261-322' }]
  for (const search of ['261322', '261 322', '261−322']) {
    assert.deepEqual(filterGroups(groups, search), [groups[0]])
  }
  const collision = { code: '261 322' }
  assert.deepEqual(filterGroups([...groups, collision], '261322'), [groups[0], collision])
})

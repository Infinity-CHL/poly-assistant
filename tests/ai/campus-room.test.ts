import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campusAnswer, campusIntent } from '../../server/ai/student/campuses.ts'

function answer(query: string) {
  const intent = campusIntent(query)
  assert(intent?.roomLookup, query)
  return campusAnswer(intent)
}

test('room navigation uses the verified campus address and never infers a floor', () => {
  for (const [query, address] of [
    ['Как пройти в аудиторию пк610?', 'Павла Корчагина, 22'],
    ['Как пройти в аудиторию ПР2403?', 'Прянишникова, 2А'],
    ['Как пройти в аудиторию ав5106?', 'Автозаводская, 16'],
    ['Где ПК-610?', 'Павла Корчагина, 22'],
    ['На каком этаже аудитория ПК 610?', 'Павла Корчагина, 22'],
  ]) {
    const result = answer(query ?? '')
    const block = result.metadata?.blocks[0]
    assert(block && block.summary && block.routeHref, query)
    assert(block.summary.includes(address ?? ''))
    assert.match(result.text, /этаж и внутренний маршрут.*не подтверждены/)
    assert.match(result.text, /Маршрут до здания/)
    assert.match(new URL(block.routeHref).searchParams.get('rtext') ?? '', /^~55\.\d+,37\.\d+$/u)
    assert.equal(new URL(block.routeHref).searchParams.get('rtt'), 'mt')
    assert.equal(result.metadata?.sources.length, 1)
  }
})

test('room navigation clarifies missing, unknown or ambiguous prefixes', () => {
  for (const query of [
    'Как пройти в аудиторию 5106?',
    'Где аудитория в 5106?',
    'Где аудитория ХХ610?',
    'Как пройти в аудиторию ПК610 или ПР2403?',
    'Где аудитория?',
    'Преподаватель перенёс пару из аудитории 305 в 405. Как понять, в каком корпусе аудитория 405?',
    'Занятие перенесли из ПР305 в аудиторию 405. В каком корпусе искать 405?',
    'Class moved from room ПК610 to room 405. Which building is room 405 in?',
  ]) {
    const result = answer(query)
    assert.match(result.text, /Уточни/)
    assert.equal(result.metadata, undefined)
  }
  assert.equal(campusIntent('Где следующая пара по расписанию?'), undefined)
  assert.equal(campusIntent('Добавь задачу в аудитории ПК610'), undefined)
  assert.equal(campusIntent('Где скачать pdf2026?'), undefined)
})

test('room lookup bypasses provider selection including unknown rooms', async () => {
  const { createStudentIntelligence } = await import('../../server/ai/student/intelligence.ts')
  let calls = 0
  const run = createStudentIntelligence(new URL('https://project.supabase.co'), 'mock', {
    async selectFunction() {
      calls++
      throw new Error('Room lookup must not invoke the provider')
    },
  }, 'mock')
  const signal = new AbortController().signal
  const known = await run('owner', 'token', 'Как пройти в аудиторию ПК610?', signal)
  assert.match(known?.text ?? '', /Корчагина, 22/)
  const unknown = await run('owner', 'token', 'Как пройти в аудиторию 5106?', signal)
  assert.match(unknown?.text ?? '', /Уточни/)
  assert.equal(calls, 0)
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { knowledgeQuery, knowledgeReviewDue, scanKnowledgeCatalog } from '../../server/ai/knowledge/retrieval.ts'

test('English aliases select verified catalog topics rather than invented instructions', () => {
  assert.match(knowledgeQuery('How do I apply for a dormitory?'), /заявление на общежитие/u)
  assert.match(knowledgeQuery('How much is the dorm fee?'), /стоимость проживания/u)
  assert.match(knowledgeQuery('How do I return from academic leave?'), /выход/u)
  assert.match(knowledgeQuery('Reset my student portal password'), /восстановление/u)
  assert.equal(knowledgeQuery('Explain JavaScript closures'), 'Explain JavaScript closures')
})
test('catalog scan paginates, detects overflow and honours abort', async () => {
  const rows = Array.from({ length: 102 }, (_, index) => index)
  const signal = new AbortController().signal
  assert.deepEqual(await scanKnowledgeCatalog(async (offset, limit) => rows.slice(offset, offset + limit), signal), rows)
  const full = Array.from({ length: 500 }, (_, index) => index)
  assert.deepEqual(await scanKnowledgeCatalog(async (offset, limit) => full.slice(offset, offset + limit), signal), full)
  await assert.rejects(scanKnowledgeCatalog(async (_, limit) => Array(limit).fill(1), signal), /scan budget/u)
  const abort = new AbortController()
  abort.abort()
  await assert.rejects(scanKnowledgeCatalog(async () => { assert.fail('Unexpected read') }, abort.signal), { name: 'AbortError' })
})
test('review age is evaluated deterministically', () => {
  const now = new Date('2026-12-11T00:00:00Z')
  assert.equal(knowledgeReviewDue('2026-09-12', now), true)
  assert.equal(knowledgeReviewDue('2026-09-13', now), false)
  assert.equal(knowledgeReviewDue('bad', now), true)
})

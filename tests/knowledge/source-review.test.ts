import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadDataset } from '../../server/knowledge/validate.ts'
import {
  reviewOfficialSources,
  type SourceReview,
} from '../../server/knowledge/source-review.ts'

test('official source reviews preserve the last good fingerprint and require editorial approval', async () => {
  const full = await loadDataset()
  const source = full.sources.find(({ url }) =>
    url.startsWith('https://mospolytech.ru/'),
  )!
  const dataset = { ...full, sources: [source] }
  const prior = new Map<string, SourceReview>()
  let content = 'First version'
  let status = 200
  let checked = '2026-12-05'
  const response: typeof fetch = async (url, init) => {
    assert.equal(String(url), source.url)
    assert.equal(init?.redirect, 'manual')
    assert.ok(init?.signal)
    return new Response(content, {
      status,
      headers: { 'Content-Type': 'text/html' },
    })
  }
  const approved = new Map<string, { url: string; digest: string }>()
  const review = async () => {
    const [item] = await reviewOfficialSources(
      dataset,
      prior,
      response,
      () => new Date(checked + 'T09:00:00Z'),
      approved,
    )
    assert(item)
    prior.set(item.id, item)
    return item
  }
  const first = await review()
  assert.equal(first.status, 'first_observation')
  assert.match(first.digest ?? '', /^[0-9a-f]{64}$/)
  assert.ok(first.requiresReview)
  assert.ok(
    first.publishedCandidates.every((id) =>
      dataset.documents.some(
        (card) => card.id === id && card.kind === 'verified',
      ),
    ),
  )
  approved.set(source.id, { url: source.url, digest: first.digest! })
  assert.equal((await review()).requiresReview, false)

  status = 503
  checked = '2026-12-06'
  const unavailable = await review()
  assert.equal(unavailable.error, 'http_503')
  assert.equal(unavailable.digest, first.digest)
  assert.equal(unavailable.lastAvailableAt, first.checkedAt)

  status = 200
  content = 'New version'
  checked = '2026-12-07'
  const changed = await review()
  assert.equal(changed.status, 'changed')
  assert.equal(changed.changedAt, changed.checkedAt)
  assert.equal(changed.requiresReview, true)
  const pending = await review()
  assert.equal(pending.status, 'unchanged')
  assert.equal(pending.requiresReview, true)
})

test('source review accepts only explicit official HTTPS hosts and never follows redirects', async () => {
  const full = await loadDataset()
  const [sample] = full.sources
  assert.ok(sample)
  const unapproved = {
    ...sample,
    id: 'alternate',
    url: 'https://other.invalid/example',
  }
  const dataset = { ...full, sources: [unapproved, sample] }
  const attempted: string[] = []
  const result = await reviewOfficialSources(
    dataset,
    new Map(),
    async (url, init) => {
      assert.equal(init?.redirect, 'manual')
      attempted.push(String(url))
      return new Response(null, { status: 302 })
    },
  )
  assert.deepEqual(attempted, [sample.url])
  assert.deepEqual(
    result.map((entry) => entry.error),
    ['source_not_allowlisted', 'http_302'],
  )
})

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { candidateChanged } from '../../scripts/release/candidate-changed.ts'
import { readCandidate } from '../../scripts/release/release-plan.ts'
import { releaseDisplayName } from '../../src/shared/lib/release-version.ts'

test('documentation pushes and edits of same-version notes do not publish', () => {
  assert.equal(candidateChanged('0.4.9', '0.4.9', 'push'), false)
  assert.equal(candidateChanged('0.4.9', '0.5.0', 'push'), true)
  assert.equal(candidateChanged(undefined, '0.5.0', 'workflow_dispatch'), true)
  assert.throws(() => candidateChanged(undefined, '0.5.0', 'push'))
  assert.throws(() => candidateChanged('0.5.0', '0.4.9', 'push'))
  assert.throws(() => candidateChanged('0.4.9', 'bad', 'push'))
})

test('release candidate is consistent across npm, lockfile, notes and changelog', () => {
  assert.match(readCandidate().version, /^0\.\d+\.\d+$/)
})

test('full release titles do not repeat the version or Beta badge in history', () => {
  assert.equal(
    releaseDisplayName('v0.5.4 Beta — Poly International 2.0', '0.5.4', true),
    'Poly International 2.0',
  )
  assert.equal(
    releaseDisplayName('Task Hub & Context Engine', '0.5.2', true),
    'Task Hub & Context Engine',
  )
  assert.equal(
    releaseDisplayName('v1.0.0 — Poly Stable', '1.0.0', false),
    'Poly Stable',
  )
  assert.equal(
    releaseDisplayName('v0.5.3 Beta — Reliability & QA Hotfix', '0.5.4', true),
    'v0.5.3 Beta — Reliability & QA Hotfix',
  )
})

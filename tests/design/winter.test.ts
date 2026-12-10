import assert from 'node:assert/strict'
import { test } from 'node:test'
import { winterActive } from '../../src/shared/theme/winter-season.ts'
import { parsePreferences } from '../../src/shared/theme/preferences.ts'

test('winter follows Moscow dates across the New Year and respects opt-out', () => {
  for (const [instant, active] of [
    ['2026-11-30T20:59:59Z', false],
    ['2026-11-30T21:00:00Z', true],
    ['2026-12-31T21:00:00Z', true],
    ['2027-01-08T20:59:59Z', true],
    ['2027-01-08T21:00:00Z', false],
    ['2027-07-01T10:00:00Z', false],
  ] as const) {
    assert.equal(winterActive(new Date(instant), true), active)
    assert.equal(winterActive(new Date(instant), false), false)
  }
  assert.equal(parsePreferences(null).winter, true)
  assert.equal(parsePreferences('{"winter":false}').winter, false)
  assert.equal(parsePreferences('{"winter":"false"}').winter, true)
})

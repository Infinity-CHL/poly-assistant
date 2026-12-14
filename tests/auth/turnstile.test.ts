import assert from 'node:assert/strict'
import { test } from 'node:test'
import { turnstileErrorCode, turnstileFailure } from '../../src/shared/ui/turnstile/diagnostics.ts'

test('only documented challenge failures get automatic retries', () => {
  for (const code of ['300010', '600010', '600999'])
    assert.deepEqual(turnstileFailure(code), { status: 'error', automatic: true })
  for (const code of ['110100', '110110', '110200', '400020', '400021', '400070'])
    assert.deepEqual(turnstileFailure(code), { status: 'configuration', automatic: false })
  assert.deepEqual(turnstileFailure('200100'), { status: 'clock', automatic: false })
  assert.deepEqual(turnstileFailure('110620'), { status: 'timeout', automatic: false })
  assert.deepEqual(turnstileFailure('200500'), { status: 'error', automatic: false })
  assert.deepEqual(turnstileFailure('unexpected'), { status: 'error', automatic: false })
  assert.equal(turnstileErrorCode('600101'), '600*')
})

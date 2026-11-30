import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QueryClient } from '@tanstack/react-query'
import { dataApiError, isTemporaryQueryError, queryErrorMessage, readableQueryData, shouldRetryQuery } from '../../src/shared/api/query-errors.ts'

test('reads retry temporary failures only and stop after two retries', () => {
  const dropped = dataApiError({ code: '', message: 'TypeError: Failed to fetch' }, 0)
  assert.equal(shouldRetryQuery(0, dropped), true)
  assert.equal(shouldRetryQuery(1, dropped), true)
  assert.equal(shouldRetryQuery(2, dropped), false)
  for (const status of [401, 403, 404, 429]) {
    assert.equal(isTemporaryQueryError(dataApiError({ code: '', message: 'Network error' }, status)), false)
  }
  assert.equal(isTemporaryQueryError(dataApiError({ code: '42501', message: 'Permission denied' }, 500)), false)
  assert.equal(isTemporaryQueryError(dataApiError({ code: '', message: 'AbortError: Request was aborted' }, 0)), false)
  assert.equal(isTemporaryQueryError(dataApiError({ code: '', message: 'Gateway unavailable' }, 503)), true)
})

test('a failed refresh retains the last successful rows until the session cache is cleared', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })
  const queryKey = ['schedule', 'student', 'day']
  await client.fetchQuery({ queryKey, queryFn: async () => ['Лекция'] })
  await assert.rejects(client.fetchQuery({
    queryKey,
    queryFn: async () => { throw new TypeError('Failed to fetch') },
    retry: false,
  }))
  assert.deepEqual(client.getQueryData(queryKey), ['Лекция'])
  const data = client.getQueryData(queryKey)
  assert.deepEqual(readableQueryData({ data, error: new TypeError('Failed to fetch') }), ['Лекция'])
  assert.match(queryErrorMessage(new TypeError('Failed to fetch'), '', true), /последние загруженные данные/)
  for (const status of [401, 403]) {
    const error = dataApiError({ code: '', message: 'Недоступно' }, status)
    assert.equal(readableQueryData({ data, error }), undefined)
  }
  client.clear()
  assert.equal(client.getQueryData(queryKey), undefined)
})

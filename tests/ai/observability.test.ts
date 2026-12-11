import assert from 'node:assert/strict'
import { test } from 'node:test'
import { observeAssistantRequest, type AssistantRequestReport } from '../../server/ai/observability.ts'

test('request reports are bounded, contain no raw payload and finish once', () => {
  const reports: AssistantRequestReport[] = []
  let time = 10
  const request = observeAssistantRequest('/api/assistant/chat', report => reports.push(report), () => time)
  assert(request)
  request.usage(120)
  request.end('error', 'provider_unavailable')
  time = 125
  request.finish(200)
  request.finish(200, true)
  assert.equal(reports.length, 1)
  assert.deepEqual(reports[0], { event: 'assistant.request', requestId: request.requestId, route: 'chat', durationMs: 115, httpStatus: 200, outcome: 'error', errorCode: 'provider_unavailable', providerTokens: 120 })
})
test('unknown URLs, invalid usage and diagnostics failure do not expose data or break requests', () => {
  const reports: AssistantRequestReport[] = []
  const report = (entry: AssistantRequestReport) => reports.push(entry)
  assert.equal(observeAssistantRequest('/api/assistant/chat?token=private', report), undefined)
  assert.equal(observeAssistantRequest('/health', report), undefined)
  const request = observeAssistantRequest('/api/assistant/actions/decide', report)
  assert(request)
  request.usage(-1)
  request.finish(200, true)
  assert.equal(reports[0]?.outcome, 'disconnected')
  assert.equal(reports[0]?.providerTokens, undefined)
  assert.doesNotThrow(() => observeAssistantRequest('/api/assistant/chat', () => { throw new Error('logger failure') })?.finish(200))
})

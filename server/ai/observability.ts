import { randomUUID } from 'node:crypto'
import type { ChatErrorCode, FinalStatus } from './types.ts'

const routes = {
  '/api/assistant/chat': 'chat',
  '/api/assistant/chat/stop': 'stop',
  '/api/assistant/actions/decide': 'action',
  '/api/assistant/quota': 'quota',
  '/api/schedule/import': 'schedule_import',
} as const

type ObservedRoute = (typeof routes)[keyof typeof routes]
export interface AssistantRequestReport {
  event: 'assistant.request'
  requestId: string
  route: ObservedRoute
  durationMs: number
  httpStatus: number
  outcome: FinalStatus | 'disconnected'
  errorCode?: ChatErrorCode
  providerTokens?: number
}

export type ReportRequest = (report: AssistantRequestReport) => void

const safeCodes = new Set<ChatErrorCode>([
  'unauthorized', 'forbidden', 'invalid_request', 'rate_limited',
  'quota_exceeded', 'server_quota_exceeded', 'model_quota_exceeded',
  'queue_full', 'queue_timeout', 'timeout', 'provider_unavailable',
  'missing_configuration', 'chat_not_found', 'chat_limit', 'message_limit',
  'context_limit', 'storage_unavailable',
])

// Observe only known POST endpoints. Never log the raw URL, request headers,
// IP, identity, task/chat IDs, message body, or provider error messages.
export function observeAssistantRequest(
  path: string | undefined,
  report: ReportRequest | undefined,
  clock = () => performance.now(),
) {
  if (!report || !path || !Object.hasOwn(routes, path)) return undefined
  const route = routes[path as keyof typeof routes]
  const requestId = randomUUID()
  const started = clock()
  let done = false
  let final: FinalStatus | undefined
  let error: ChatErrorCode | undefined
  let tokens: number | undefined
  return {
    requestId,
    end(status: FinalStatus, code?: ChatErrorCode) {
      if (status === 'completed' || status === 'error' || status === 'interrupted') final = status
      if (code && safeCodes.has(code)) error = code
    },
    usage(value: number | undefined) {
      if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 3_100_000)
        tokens = value
    },
    finish(httpStatus: number, disconnected = false) {
      if (done) return
      done = true
      const elapsed = clock() - started
      const status = Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599 ? httpStatus : 500
      try {
        report({
          event: 'assistant.request', requestId, route,
          durationMs: Number.isFinite(elapsed) ? Math.max(0, Math.round(elapsed)) : 0,
          httpStatus: status,
          outcome: disconnected ? 'disconnected' : (final ?? (status >= 400 ? 'error' : 'completed')),
          ...(error ? { errorCode: error } : {}),
          ...(tokens !== undefined ? { providerTokens: tokens } : {}),
        })
      } catch {
        // Diagnostics must not change the result of a student request.
      }
    },
  }
}

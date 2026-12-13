import type { AssistantMetadata } from './assistant-response.ts'

export interface TurnRequest {
  chatId: string
  newChat: boolean
  userMessageId: string
  attemptId: string
  text?: string
  language?: 'ru' | 'en'
}

export type FinalStatus = 'completed' | 'interrupted' | 'error'

export type ChatErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'invalid_request'
  | 'rate_limited'
  | 'quota_exceeded'
  | 'guest_quota_exceeded'
  | 'guest_session_unavailable'
  | 'server_quota_exceeded'
  | 'model_quota_exceeded'
  | 'queue_full'
  | 'queue_timeout'
  | 'timeout'
  | 'provider_unavailable'
  | 'missing_configuration'
  | 'chat_not_found'
  | 'chat_limit'
  | 'message_limit'
  | 'context_limit'
  | 'storage_unavailable'

export type ChatEvent =
  | { type: 'queued' }
  | { type: 'start'; chatId: string; answerId: string }
  | { type: 'delta'; text: string }
  | {
      type: 'end'
      status: FinalStatus
      code?: ChatErrorCode
      metadata?: AssistantMetadata
    }

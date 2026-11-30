import type { AssistantMetadata } from '../../src/shared/lib/assistant-response.ts'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export type ProviderMessage = ChatMessage | { role: 'system'; content: string }

export interface TurnRequest {
  chatId: string
  newChat: boolean
  userMessageId: string
  attemptId: string
  text?: string
}

export type FinalStatus = 'completed' | 'interrupted' | 'error'

export type ChatErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'invalid_request'
  | 'rate_limited'
  | 'quota_exceeded'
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

export class ChatError extends Error {
  readonly code: ChatErrorCode

  constructor(code: ChatErrorCode) {
    super(code)
    this.code = code
  }
}

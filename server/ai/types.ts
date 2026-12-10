import type { ChatErrorCode } from '../../src/shared/lib/chat-contract.ts'
export type { ChatErrorCode, ChatEvent, FinalStatus, TurnRequest } from '../../src/shared/lib/chat-contract.ts'

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export type ProviderMessage = ChatMessage | { role: 'system'; content: string }

export class ChatError extends Error {
  readonly code: ChatErrorCode

  constructor(code: ChatErrorCode) {
    super(code)
    this.code = code
  }
}

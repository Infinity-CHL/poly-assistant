import type { AssistantMetadata } from '../../src/shared/lib/assistant-response.ts'
import {
  ChatError,
  type ChatMessage,
  type FinalStatus,
  type TurnRequest,
} from './types.ts'

export interface Turn {
  run: boolean
  chatId: string
  answerId: string
  text: string
  status: FinalStatus | 'pending'
  history: ChatMessage[]
}

export interface ChatStore {
  begin(ownerId: string, turn: TurnRequest): Promise<Turn>
  finish(
    ownerId: string,
    turn: TurnRequest,
    answerId: string,
    status: FinalStatus,
    text: string,
    metadata?: AssistantMetadata,
  ): Promise<void>
}

interface StoreConfig {
  supabaseUrl: URL
  secretKey: string
  dailyLimit: number
  chatLimit: number
  messageLimit: number
  contextLimit: number
}

const rejected = [
  'chat_not_found',
  'invalid_request',
  'rate_limited',
  'quota_exceeded',
  'chat_limit',
  'message_limit',
] as const

function validHistory(value: unknown): value is ChatMessage[] {
  return (
    Array.isArray(value) &&
    value.every((item: unknown) => {
      if (
        !item ||
        typeof item !== 'object' ||
        !('role' in item) ||
        !('content' in item)
      )
        return false
      return (
        (item.role === 'user' || item.role === 'assistant') &&
        typeof item.content === 'string'
      )
    })
  )
}

export function createChatStore(config: StoreConfig): ChatStore {
  async function rpc(
    name: string,
    payload: Record<string, unknown>,
    optional = false,
  ): Promise<unknown> {
    let response: Response
    let result: unknown
    try {
      response = await fetch(
        new URL('/rest/v1/rpc/' + name, config.supabaseUrl),
        {
          method: 'POST',
          headers: {
            apikey: config.secretKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          redirect: 'error',
          signal: AbortSignal.timeout(8_000),
        },
      )
      result = await response.json()
    } catch {
      throw new ChatError('storage_unavailable')
    }
    if (!response.ok) {
      if (
        optional &&
        result &&
        typeof result === 'object' &&
        'code' in result &&
        result.code === 'PGRST202'
      )
        return undefined
      const message =
        result && typeof result === 'object' && 'message' in result
          ? result.message
          : undefined
      throw new ChatError(
        rejected.find((code) => code === message) ?? 'storage_unavailable',
      )
    }
    return result
  }

  return {
    async begin(ownerId, turn) {
      const result = await rpc('begin_chat_turn', {
        p_owner: ownerId,
        p_chat: turn.chatId,
        p_new: turn.newChat,
        p_user_message: turn.userMessageId,
        p_attempt: turn.attemptId,
        p_text: turn.text ?? null,
        p_chat_limit: config.chatLimit,
        p_message_limit: config.messageLimit,
        p_daily_limit: config.dailyLimit,
        p_context_limit: config.contextLimit,
      })
      if (!result || typeof result !== 'object')
        throw new ChatError('storage_unavailable')
      const { run, chatId, answerId, text, status, history } = result as Record<
        string,
        unknown
      >
      if (
        typeof run !== 'boolean' ||
        chatId !== turn.chatId ||
        typeof answerId !== 'string' ||
        typeof text !== 'string' ||
        (status !== 'pending' &&
          status !== 'completed' &&
          status !== 'interrupted' &&
          status !== 'error') ||
        !validHistory(history)
      ) {
        throw new ChatError('storage_unavailable')
      }
      return { run, chatId, answerId, text, status, history }
    },
    async finish(ownerId, turn, answerId, status, text, metadata) {
      const payload = {
        p_owner: ownerId,
        p_chat: turn.chatId,
        p_answer: answerId,
        p_attempt: turn.attemptId,
        p_status: status,
        p_text: text,
      }
      const saved = metadata
        ? ((await rpc(
            'finish_chat_turn_with_metadata',
            { ...payload, p_metadata: metadata },
            true,
          )) ?? (await rpc('finish_chat_turn', payload)))
        : await rpc('finish_chat_turn', payload)
      if (saved !== true) throw new ChatError('storage_unavailable')
    },
  }
}

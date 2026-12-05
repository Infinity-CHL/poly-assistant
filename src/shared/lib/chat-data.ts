import { readAssistantMetadata, object } from './assistant-response.ts'
import { readText, readUuid, validTimestamp } from './data-validation.ts'

export const maxSavedChats = 50
export const maxSavedMessages = 200
export const maxDailyAssistantRequests = 100
export const maxMessageLength = 4000
export const maxAnswerLength = 16_000

export function readChatSummaries(value: unknown) {
  if (!Array.isArray(value) || value.length > maxSavedChats)
    throw new Error('Не удалось прочитать список диалогов.')
  return value.map((entry) => {
    const { id: rawId, title: rawTitle, updated_at } = object(entry)
    const id = readUuid(rawId)
    const title = readText(rawTitle, 240)
    if (!id || !title || !validTimestamp(updated_at))
      throw new Error('Не удалось прочитать список диалогов.')
    return { id, title, updated_at }
  })
}

export function readTranscript(value: unknown) {
  if (!Array.isArray(value) || value.length > maxSavedMessages)
    throw new Error('Не удалось прочитать историю диалога.')
  return value.map((entry) => {
    const {
      id: rawId,
      role,
      content,
      status,
      reply_to: rawReply,
      created_at,
      assistant_metadata,
    } = object(entry)
    const id = readUuid(rawId)
    const reply_to = readUuid(rawReply)
    if (
      !id ||
      (role !== 'assistant' && role !== 'user') ||
      (status !== 'pending' &&
        status !== 'completed' &&
        status !== 'interrupted' &&
        status !== 'error') ||
      typeof content !== 'string' ||
      content.includes('\0') ||
      [...content].length > maxAnswerLength ||
      (rawReply !== null && !reply_to) ||
      !validTimestamp(created_at)
    )
      throw new Error('Не удалось прочитать историю диалога.')
    return {
      id,
      role,
      content,
      status,
      reply_to,
      created_at,
      metadata:
        role === 'assistant'
          ? readAssistantMetadata(assistant_metadata)
          : undefined,
    }
  })
}

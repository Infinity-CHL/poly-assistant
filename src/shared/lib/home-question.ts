import type { TurnRequest } from './chat-contract.ts'
import { maxMessageLength } from './chat-data.ts'
import { readText, readUuid } from './data-validation.ts'

const key = 'poly-assistant:home-question'

export function readHomeQuestion(owner: string): TurnRequest | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (saved?.owner !== owner || !owner) return
    const turn = saved.turn
    const chatId = readUuid(turn?.chatId)
    const userMessageId = readUuid(turn?.userMessageId)
    const attemptId = readUuid(turn?.attemptId)
    const text = readText(turn?.text, maxMessageLength)
    if (chatId && userMessageId && attemptId && text) {
      return { chatId, userMessageId, attemptId, newChat: true, text }
    }
  } catch {
    // The question can still be sent when browser storage is unavailable.
  }
}

export function forgetHomeQuestion(owner: string | null) {
  try {
    if (!owner || !readHomeQuestion(owner)) sessionStorage.removeItem(key)
  } catch {
    // Storage is optional.
  }
}

export function saveHomeQuestion(owner: string, turn?: TurnRequest) {
  try {
    if (turn) sessionStorage.setItem(key, JSON.stringify({ owner, turn }))
    else if (readHomeQuestion(owner)) sessionStorage.removeItem(key)
  } catch {
    // The live composer still retains the question on failure.
  }
}

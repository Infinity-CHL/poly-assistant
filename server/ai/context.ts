import {
  uuidPattern as uuid,
  type TaskActionRequest,
} from '../../src/shared/lib/task-action.ts'
import { object } from '../../src/shared/lib/assistant-response.ts'
import {
  ChatError,
  type ChatMessage,
  type ProviderMessage,
  type TurnRequest,
} from './types.ts'

const writeTasks =
  /(?:^|[^\p{L}])(?:создай|создать|добавь|добавить|запиши|записать|заведи|поставь|внеси|удали|удалить|измени|изменить|обнови|обновить|перенеси|перенести|отметь|отметить|закрой|заверши)\s+(?:.{0,45}?\s)?(?:задач\p{L}*|дедлайн\p{L}*)(?=$|[^\p{L}])/u
const send =
  /(?:^|[^\p{L}])(?:отправь|подай|закажи|оформи|напомни|поставь|запланируй)\s+(?:.{0,40}?\s)?(?:уведомлени\p{L}*|напоминани\p{L}*|заявлени\p{L}*|справк\p{L}*|сообщени\p{L}*)(?=$|[^\p{L}])/u

export function unsupportedExternalAction(query: string) {
  const text = query.normalize('NFKC').toLocaleLowerCase('ru').trim()
  if (!/^(?:а\s+)?как\s+/u.test(text) && send.test(text))
    return 'Я могу подсказать порядок действий. Отправка заявлений, заказ справок и настройка напоминаний через чат пока недоступны.'
}

export function unsupportedAction(query: string) {
  const text = query.normalize('NFKC').toLocaleLowerCase('ru')
  if (
    /^(?:а\s+)?как\s+/u.test(text.trim()) &&
    !/[.!?]\s+\p{L}/u.test(text.trim())
  )
    return undefined
  if (writeTasks.test(text))
    return 'Через чат можно посмотреть задачи. Чтобы добавить или изменить их, открой раздел «Задачи».'
  return unsupportedExternalAction(query)
}

export function readTaskActionRequest(input: unknown): TaskActionRequest {
  const { chatId, answerId, actionId, decision, ...extra } = object(input)
  if (
    Object.keys(extra).length ||
    typeof chatId !== 'string' ||
    typeof answerId !== 'string' ||
    typeof actionId !== 'string' ||
    !uuid.test(chatId) ||
    !uuid.test(answerId) ||
    !uuid.test(actionId) ||
    (decision !== 'confirm' &&
      decision !== 'confirm_delete' &&
      decision !== 'cancel')
  )
    throw new ChatError('invalid_request')
  return { chatId, answerId, actionId, decision }
}

export function readTurn(input: unknown, maxChars: number): TurnRequest {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new ChatError('invalid_request')
  const { chatId, newChat, userMessageId, attemptId, text } = input as Record<
    string,
    unknown
  >
  if (
    Object.keys(input).some(
      (key) =>
        !['chatId', 'newChat', 'userMessageId', 'attemptId', 'text'].includes(
          key,
        ),
    ) ||
    typeof chatId !== 'string' ||
    !uuid.test(chatId) ||
    typeof userMessageId !== 'string' ||
    !uuid.test(userMessageId) ||
    typeof attemptId !== 'string' ||
    !uuid.test(attemptId) ||
    typeof newChat !== 'boolean' ||
    (newChat && text === undefined) ||
    (text !== undefined &&
      (typeof text !== 'string' ||
        !text.trim() ||
        Array.from(text).length > maxChars ||
        text.includes('\0')))
  )
    throw new ChatError('invalid_request')
  return {
    chatId,
    newChat,
    userMessageId,
    attemptId,
    text: typeof text === 'string' ? text.trim() : undefined,
  }
}

export async function boundContext(
  prompt: string,
  history: readonly ChatMessage[],
  limit: number,
  count: (texts: readonly string[]) => Promise<readonly number[]>,
): Promise<ProviderMessage[]> {
  const messages = history.slice(-20)
  if (messages.at(-1)?.role !== 'user') throw new ChatError('invalid_request')

  // Bound the tokenizer request itself before measuring the model's actual token counts.
  let bytes = Buffer.byteLength(prompt, 'utf8')
  let start = messages.length
  while (start > 0) {
    const message = messages[start - 1]
    if (!message) break
    bytes += Buffer.byteLength(message.content, 'utf8')
    if (bytes > 48_000) break
    start -= 1
  }
  const candidates = messages.slice(start)
  const counts = await count([
    prompt,
    ...candidates.map((message) => message.content),
  ])
  const [systemTokens, ...messageTokens] = counts
  if (systemTokens === undefined || messageTokens.length !== candidates.length)
    throw new ChatError('provider_unavailable')

  const context: ChatMessage[] = []
  let remaining = limit - systemTokens - 64
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    const message = candidates[i]
    const tokens = messageTokens[i]
    if (!message || tokens === undefined || tokens + 16 > remaining) break
    context.unshift(message)
    remaining -= tokens + 16
  }
  if (!context.length) throw new ChatError('context_limit')
  if (context[0]?.role === 'assistant') context.shift()
  return [{ role: 'system', content: prompt }, ...context]
}

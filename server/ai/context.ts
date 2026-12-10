import {
  readTaskProposalChanges,
  type TaskActionRequest,
} from '../../src/shared/lib/task-action.ts'
import { readText, readUuid } from '../../src/shared/lib/data-validation.ts'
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

export function unsupportedExternalAction(query: string, language: 'ru' | 'en' = 'ru') {
  const text = query.normalize('NFKC').toLocaleLowerCase('ru').trim()
  const reminder = /^(?:(?:пожалуйста[, ]+|можешь\s+|please[, ]+|(?:can|could|would) you\s+))*?(?:напомни(?:те)?(?:\s|$)|(?:поставь|создай|установи)\s+напоминание(?:\s|$)|remind me(?:\s|$)|(?:set|create|schedule) (?:a )?reminder(?:\s|$))/u
  if (reminder.test(text))
    return language === 'en'
      ? 'Scheduled reminders in chat are not available yet. You can create a task with a deadline; the app shows deadline notifications while it is open.'
      : 'Отдельные напоминания через чат пока недоступны. Можно создать задачу с дедлайном: уведомления о сроках появляются в открытом приложении.'
  if (!/^(?:а\s+)?как\s+/u.test(text) && send.test(text))
    return (language === 'en' ? "I can explain the process. Submitting applications, ordering certificates and setting reminders are unavailable in chat." : 'Я могу подсказать порядок действий. Отправка заявлений, заказ справок и настройка напоминаний через чат пока недоступны.')
}

export function unsupportedAction(query: string, language: 'ru' | 'en' = 'ru') {
  const text = query.normalize('NFKC').toLocaleLowerCase('ru')
  if (
    /^(?:а\s+)?как\s+/u.test(text.trim()) &&
    !/[.!?]\s+\p{L}/u.test(text.trim())
  )
    return undefined
  if (writeTasks.test(text))
    return (language === 'en' ? "You can view your tasks here. Open Tasks to add or edit them." : 'Через чат можно посмотреть задачи. Чтобы добавить или изменить их, открой раздел «Задачи».')
  return unsupportedExternalAction(query, language)
}

export function readTaskActionRequest(input: unknown): TaskActionRequest {
  const {
    chatId: rawChat,
    answerId: rawAnswer,
    actionId: rawAction,
    decision,
    revised: changes,
    ...extra
  } = object(input)
  const [chatId, answerId, actionId] = [rawChat, rawAnswer, rawAction].map(
    readUuid,
  )
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new ChatError('invalid_request')
  if (
    Object.keys(extra).length ||
    !chatId ||
    !answerId ||
    !actionId ||
    (decision !== 'confirm' &&
      decision !== 'confirm_delete' &&
      decision !== 'cancel')
  )
    throw new ChatError('invalid_request')
  const revised = readTaskProposalChanges(changes)
  if (changes !== undefined && (!revised || decision !== 'confirm'))
    throw new ChatError('invalid_request')
  return { chatId, answerId, actionId, decision, ...(revised && { revised }) }
}

export function readTurn(input: unknown, maxChars: number): TurnRequest {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new ChatError('invalid_request')
  const {
    chatId: rawChat,
    newChat,
    userMessageId: rawMessage,
    attemptId: rawAttempt,
    text: rawText,
    language,
  } = object(input)
  const [chatId, userMessageId, attemptId] = [
    rawChat,
    rawMessage,
    rawAttempt,
  ].map(readUuid)
  const text = rawText === undefined ? undefined : readText(rawText, maxChars)
  if (
    Object.keys(input).some(
      (key) =>
        !['chatId', 'newChat', 'userMessageId', 'attemptId', 'text', 'language'].includes(
          key,
        ),
    ) ||
    !chatId ||
    !userMessageId ||
    !attemptId ||
    typeof newChat !== 'boolean' ||
    (newChat && !text) ||
    text === null ||
    (language !== undefined && language !== 'ru' && language !== 'en')
  )
    throw new ChatError('invalid_request')
  return {
    chatId,
    newChat,
    userMessageId,
    attemptId,
    text,
    ...(language === 'ru' || language === 'en' ? { language } : {}),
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

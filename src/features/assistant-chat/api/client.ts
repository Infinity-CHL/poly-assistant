import {
  maxAnswerLength,
  maxDailyAssistantRequests,
} from '../../../shared/lib/chat-data.ts'
import { readUuid } from '../../../shared/lib/data-validation.ts'
import { assistantApiOrigin } from '../../../shared/config/assistant-api.ts'
import { waitForAssistantHost } from './host-readiness.ts'
import {
  readAssistantMetadata,
  taskActionCards,
} from '../../../shared/lib/assistant-response.ts'
import type { TaskActionRequest } from '../../../shared/lib/task-action.ts'
import { readEventData } from '../../../shared/lib/event-stream.ts'
import type {
  ChatErrorCode,
  ChatEvent,
  TurnRequest,
} from '../../../shared/lib/chat-contract.ts'

export type { ChatEvent, TurnRequest } from '../../../shared/lib/chat-contract.ts'

const errors = {
  unauthorized: 'Сессия истекла. Войди в аккаунт снова.',
  forbidden: 'У твоего аккаунта пока нет доступа к чату.',
  invalid_request: 'Проверь длину сообщения и попробуй снова.',
  rate_limited: 'Поли ещё обрабатывает запрос. Попробуй чуть позже.',
  guest_quota_exceeded: 'Гостевой лимит из 20 запросов исчерпан. Зарегистрируйся, чтобы продолжить.',
  guest_session_unavailable: 'Гостевой доступ недоступен или истёк.',
  quota_exceeded: 'Дневной лимит чата исчерпан. Возвращайся завтра.',
  server_quota_exceeded:
    'Общий дневной лимит ассистента исчерпан. Попробуй завтра.',
  model_quota_exceeded: 'Дневной лимит модели исчерпан. Попробуй завтра.',
  queue_full: 'Очередь ассистента заполнена. Попробуй чуть позже.',
  queue_timeout: 'Время ожидания в очереди истекло. Попробуй снова.',
  timeout: 'Поли не успел ответить. Попробуй снова.',
  provider_unavailable: 'Поли временно не может ответить. Попробуй позже.',
  missing_configuration: 'Чат пока недоступен.',
  chat_not_found: 'Диалог не найден.',
  chat_limit:
    'Лимит диалогов исчерпан. Можно продолжить существующий или удалить ненужный.',
  message_limit: 'В этом диалоге достигнут лимит сообщений. Начни новый чат.',
  context_limit:
    'Сообщение слишком объёмное для Поли. Сократи его и попробуй снова.',
  storage_unavailable: 'Не удалось сохранить диалог. Попробуй позже.',
  backend_starting: 'Поли ещё запускается. Попробуй чуть позже.',
  backend_unavailable: 'Не удалось связаться с Поли. Попробуй чуть позже.',
  offline: 'Нет интернета. Проверь соединение и попробуй снова.',
} satisfies Record<
  ChatErrorCode | 'backend_starting' | 'backend_unavailable' | 'offline',
  string
>

type ErrorCode = keyof typeof errors

const errorsEn: Record<ErrorCode, string> = {
  unauthorized: 'Your session expired. Sign in again.',
  forbidden: 'Your account does not have chat access.',
  invalid_request: 'Check the length of your message and try again.',
  rate_limited: 'Poly is still processing a request. Try again shortly.',
  guest_quota_exceeded: 'You have used all 20 guest requests. Sign up to continue.',
  guest_session_unavailable: 'Guest access is unavailable or has expired.',
  quota_exceeded: 'You reached your daily chat limit. Try again tomorrow.',
  server_quota_exceeded: 'The assistant reached its daily limit. Try again tomorrow.',
  model_quota_exceeded: 'The model reached its daily limit. Try again tomorrow.',
  queue_full: 'The assistant queue is full. Try again shortly.',
  queue_timeout: 'Waiting for the assistant took too long. Try again.',
  timeout: 'Poly couldn’t answer in time. Try again.',
  provider_unavailable: 'Poly can’t answer right now. Try again later.',
  missing_configuration: 'Chat is currently unavailable.',
  chat_not_found: 'Conversation not found.',
  chat_limit: 'You reached the conversation limit. Continue an existing chat or delete one you no longer need.',
  message_limit: 'This conversation reached its message limit. Start a new chat.',
  context_limit: 'Your message is too long for Poly. Shorten it and try again.',
  storage_unavailable: 'We couldn’t save the conversation. Try again later.',
  backend_starting: 'Poly is still starting. Try again shortly.',
  backend_unavailable: 'We couldn’t reach Poly. Try again shortly.',
  offline: 'You are offline. Check your connection and try again.',
}

export function assistantErrorMessage(code: ErrorCode, language: 'ru' | 'en') {
  return (language === 'en' ? errorsEn : errors)[code]
}

export class AssistantRequestError extends Error {
  readonly code: ErrorCode

  constructor(code: ErrorCode) {
    super(errors[code])
    this.code = code
  }
}

function safeCode(code: unknown): code is ErrorCode {
  return typeof code === 'string' && Object.hasOwn(errors, code)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

const hostedOrigin = assistantApiOrigin(import.meta.env?.VITE_ASSISTANT_API_URL)
let readyUntil = 0

export { maxMessageLength } from '../../../shared/lib/chat-data.ts'

async function request(
  path: string,
  body: unknown,
  token: string | undefined,
  signal: AbortSignal,
) {
  if (!token) throw new AssistantRequestError('unauthorized')
  if (navigator.onLine === false) throw new AssistantRequestError('offline')

  if (
    hostedOrigin &&
    (path === '/api/assistant/chat' || path === '/api/assistant/quota') &&
    Date.now() >= readyUntil
  ) {
    if (!(await waitForAssistantHost(hostedOrigin, signal)))
      throw new AssistantRequestError('backend_starting')
    readyUntil = Date.now() + 60_000
  }

  const response = await fetch(hostedOrigin ? hostedOrigin + path : path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal,
  })
  if (response.ok) return response

  const value: unknown = response.headers
    .get('content-type')
    ?.includes('application/json')
    ? await response.json().catch(() => null)
    : null
  if (isRecord(value) && safeCode(value.code))
    throw new AssistantRequestError(value.code)
  if (response.status === 401) throw new AssistantRequestError('unauthorized')
  if (response.status === 403) throw new AssistantRequestError('forbidden')
  throw new AssistantRequestError('backend_unavailable')
}

export async function* streamAnswer(
  turn: TurnRequest,
  token: string | undefined,
  signal: AbortSignal,
): AsyncGenerator<ChatEvent> {
  try {
    const response = await request('/api/assistant/chat', turn, token, signal)
    if (
      !response.body ||
      !response.headers.get('content-type')?.includes('text/event-stream')
    ) {
      throw new AssistantRequestError('backend_unavailable')
    }
    let started = false
    let answerLength = 0
    for await (const data of readEventData(response.body)) {
      const value: unknown = JSON.parse(data)
      if (!isRecord(value)) break
      const answerId = readUuid(value.answerId)

      if (!started && value.type === 'queued') {
        yield { type: 'queued' }
      } else if (
        !started &&
        value.type === 'start' &&
        value.chatId === turn.chatId &&
        answerId !== null
      ) {
        started = true
        yield { type: 'start', chatId: turn.chatId, answerId }
      } else if (
        started &&
        value.type === 'delta' &&
        typeof value.text === 'string'
      ) {
        answerLength += [...value.text].length
        if (value.text.includes('\0') || answerLength > maxAnswerLength) break
        yield { type: 'delta', text: value.text }
      } else if (
        value.type === 'end' &&
        ((started && value.status === 'completed') ||
          value.status === 'interrupted' ||
          value.status === 'error')
      ) {
        if (value.status === 'error') {
          throw new AssistantRequestError(
            safeCode(value.code) ? value.code : 'provider_unavailable',
          )
        }
        const metadata =
          value.status === 'completed'
            ? readAssistantMetadata(value.metadata)
            : undefined
        yield {
          type: 'end',
          status: value.status,
          ...(metadata ? { metadata } : {}),
        }
        return
      } else break
    }
    throw new AssistantRequestError('backend_unavailable')
  } catch (error) {
    if (signal.aborted || error instanceof AssistantRequestError) throw error
    throw new AssistantRequestError(
      navigator.onLine === false ? 'offline' : 'backend_unavailable',
    )
  }
}

export async function loadAssistantQuota(
  token: string | undefined,
  signal: AbortSignal,
) {
  const response = await request('/api/assistant/quota', {}, token, signal)
  const value: unknown = await response
    .json()
    .catch(() => null)
    .catch(() => null)
  if (
    !isRecord(value) ||
    typeof value.remaining !== 'number' ||
    !Number.isInteger(value.remaining) ||
    value.remaining < 0 ||
    value.remaining > maxDailyAssistantRequests
  )
    throw new AssistantRequestError('storage_unavailable')
  return value.remaining
}

export async function stopAnswer(attemptId: string, token: string | undefined) {
  await request(
    '/api/assistant/chat/stop',
    { attemptId },
    token,
    AbortSignal.timeout(6_000),
  )
}

export async function decideTaskAction(
  input: TaskActionRequest,
  token: string | undefined,
) {
  const response = await request(
    '/api/assistant/actions/decide',
    input,
    token,
    AbortSignal.timeout(12_000),
  )
  const value: unknown = await response.json()
  const metadata = isRecord(value)
    ? readAssistantMetadata(value.metadata)
    : undefined
  const action = taskActionCards(metadata).find(
    (card) => card.id === input.actionId,
  )
  if (!metadata || !action || action.state === 'awaiting_confirmation')
    throw new AssistantRequestError('storage_unavailable')
  return { metadata, action }
}

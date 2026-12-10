import { readAssistantAccess } from './access.ts'
import { readModelRouting } from './model-routing.ts'
import {
  maxDailyAssistantRequests,
  maxMessageLength,
  maxSavedChats,
  maxSavedMessages,
} from '../../src/shared/lib/chat-data.ts'

export interface GigaChatConfig {
  authorizationKey: string
  timeoutMs: number
  maxRequestBytes?: number
}

export function loadGigaChatConfig(): GigaChatConfig {
  if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    throw new Error(
      'Для GigaChat требуется включённая проверка сертификатов TLS.',
    )
  }
  const authorizationKey = process.env.GIGACHAT_AUTH_KEY?.trim()
  if (!authorizationKey || !/^[A-Za-z0-9+/]+={0,2}$/.test(authorizationKey)) {
    throw new Error(
      'Укажи GIGACHAT_AUTH_KEY в .env.server.local в формате Base64 без префикса Basic.',
    )
  }

  return { authorizationKey, timeoutMs: 20_000 }
}

function limit(
  name: string,
  fallback: number,
  minimum = 1,
  maximum = fallback,
) {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error('Некорректный лимит ' + name)
  }
  return value
}

export function isAssistantOrigin(origin: string) {
  const url = URL.parse(origin)
  return Boolean(
    url &&
    !url.hostname.includes('*') &&
    url.origin === origin &&
    (url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))),
  )
}

export function loadAssistantConfig() {
  const ownerId = process.env.ASSISTANT_OWNER_ID?.trim().toLowerCase()
  const supabaseUrl = URL.parse(
    process.env.SUPABASE_URL?.trim() ||
      process.env.VITE_SUPABASE_URL?.trim() ||
      '',
  )
  const publishableKey =
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
  const secretKey = process.env.SUPABASE_SECRET_KEY?.trim()
  const allowedOrigins = new Set(
    (
      process.env.ASSISTANT_ALLOWED_ORIGINS ??
      'http://localhost:5173,http://127.0.0.1:5173'
    )
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  )

  if (
    !ownerId ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(ownerId) ||
    !supabaseUrl ||
    supabaseUrl.protocol !== 'https:' ||
    supabaseUrl.href !== supabaseUrl.origin + '/' ||
    !publishableKey?.startsWith('sb_publishable_') ||
    [...allowedOrigins].some((origin) => !isAssistantOrigin(origin))
  )
    throw new Error('Некорректная конфигурация сервера ассистента.')

  const inputTokens = limit('ASSISTANT_INPUT_TOKENS', 12288, 256)
  const outputTokens = limit('ASSISTANT_OUTPUT_TOKENS', 2048)
  const globalTokenLimit = limit('ASSISTANT_GLOBAL_DAILY_TOKENS', 3_100_000)
  const maxRequestBytes = inputTokens + 12_288

  return {
    ownerId,
    access: readAssistantAccess(process.env),
    supabaseUrl,
    publishableKey,
    secretKey: secretKey?.startsWith('sb_secret_') ? secretKey : undefined,
    dailyLimits: {
      owner: limit('ASSISTANT_DAILY_LIMIT', maxDailyAssistantRequests),
      team: limit('ASSISTANT_TEAM_DAILY_LIMIT', 30, 1, 100),
      student: limit('ASSISTANT_STUDENT_DAILY_LIMIT', 10, 1, 100),
    },
    globalDailyLimit: limit('ASSISTANT_GLOBAL_DAILY_LIMIT', 100, 1, 1000),
    globalTokenLimit,
    tokenReservation: maxRequestBytes + Math.max(outputTokens, 256) + 4_096,
    maxRequestBytes,
    queueSize: limit('ASSISTANT_QUEUE_SIZE', 8),
    queueWaitMs: limit('ASSISTANT_QUEUE_WAIT_MS', 45_000),
    chatLimit: limit('ASSISTANT_CHAT_LIMIT', maxSavedChats),
    messageLimit: limit('ASSISTANT_MESSAGE_LIMIT', maxSavedMessages, 2),
    messageChars: limit('ASSISTANT_MESSAGE_CHARS', maxMessageLength),
    contextLimit: limit('ASSISTANT_CONTEXT_MESSAGES', 20),
    inputTokens,
    outputTokens,
    allowedOrigins,
    routing: readModelRouting(process.env, globalTokenLimit),
  }
}

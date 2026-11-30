export interface GigaChatConfig {
  authorizationKey: string
  timeoutMs: number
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

function limit(name: string, fallback: number, minimum = 1) {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isSafeInteger(value) || value < minimum || value > fallback) {
    throw new Error('Некорректный лимит ' + name)
  }
  return value
}

export function isAssistantOrigin(origin: string) {
  const url = URL.parse(origin)
  return Boolean(
    url && !url.hostname.includes('*') && url.origin === origin && (
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    ),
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

  return {
    ownerId,
    supabaseUrl,
    publishableKey,
    secretKey: secretKey?.startsWith('sb_secret_') ? secretKey : undefined,
    dailyLimit: limit('ASSISTANT_DAILY_LIMIT', 100),
    chatLimit: limit('ASSISTANT_CHAT_LIMIT', 50),
    messageLimit: limit('ASSISTANT_MESSAGE_LIMIT', 200, 2),
    messageChars: limit('ASSISTANT_MESSAGE_CHARS', 4000),
    contextLimit: limit('ASSISTANT_CONTEXT_MESSAGES', 20),
    inputTokens: limit('ASSISTANT_INPUT_TOKENS', 12288, 256),
    outputTokens: limit('ASSISTANT_OUTPUT_TOKENS', 2048),
    allowedOrigins,
    model: process.env.LLM_MODEL?.trim() || 'GigaChat-2-Pro',
  }
}

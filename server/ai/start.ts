import { createCrossDomainTools } from './cross-domain.ts'
import { loadAssistantConfig, loadGigaChatConfig } from './config.ts'
import { createEngine } from './engine.ts'
import { createAssistantServer } from './http.ts'
import { GigaChatError, createGigaChatClient } from './providers/gigachat.ts'
import { createKnowledgeRetrieval } from './knowledge/rag.ts'
import { createScheduleIntelligence } from './schedule/intelligence.ts'
import { createTaskActionProposer } from './student/task-actions.ts'
import { createStudentIntelligence } from './student/intelligence.ts'
import { createChatStore } from './store.ts'
import { ChatError } from './types.ts'

const production = process.argv.includes('--production')

async function loadDependencies() {
  try {
    const config = loadAssistantConfig()
    const provider = createGigaChatClient(loadGigaChatConfig())
    const { secretKey, ...settings } = config
    if (
      production &&
      (!secretKey ||
        !settings.allowedOrigins.size ||
        [...settings.allowedOrigins].some(
          (origin) => !origin.startsWith('https://'),
        ))
    ) {
      console.error(
        'Production требует SUPABASE_SECRET_KEY и точные HTTPS origins.',
      )
      return undefined
    }
    if (!secretKey)
      console.error(
        'Укажи серверный SUPABASE_SECRET_KEY в .env.server.local для истории чата.',
      )
    if (production && process.env.ASSISTANT_PREFLIGHT_ON_START === 'true') {
      const [supabase, gigaChat] = await Promise.allSettled([
        fetch(new URL('/auth/v1/settings', config.supabaseUrl), {
          headers: { apikey: config.publishableKey },
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        }).then(async (response) => {
          await response.body?.cancel()
          if (!response.ok) throw new Error('Supabase unavailable')
        }),
        provider.listModels().then((models) => {
          if (!models.includes(config.model))
            throw new Error('Model unavailable')
        }),
      ])
      console.info('Проверка egress Supabase HTTPS — ' + supabase.status)
      console.info(
        'Проверка egress GigaChat OAuth и модели — ' + gigaChat.status,
      )
      if (
        gigaChat.status === 'rejected' &&
        gigaChat.reason instanceof GigaChatError
      )
        console.error(gigaChat.reason.message)
      if (supabase.status !== 'fulfilled' || gigaChat.status !== 'fulfilled')
        return undefined
    }
    const retrieveKnowledge = createKnowledgeRetrieval(
      config.supabaseUrl,
      config.publishableKey,
    )
    return {
      ...settings,
      taskActions:
        secretKey && process.env.ASSISTANT_TASK_ACTIONS_ENABLED === 'true'
          ? createTaskActionProposer(
              config.supabaseUrl,
              config.publishableKey,
              provider,
              config.model,
            )
          : undefined,
      crossDomain: createCrossDomainTools(
        config.supabaseUrl,
        config.publishableKey,
        provider,
        config.model,
        retrieveKnowledge,
      ),
      student: createStudentIntelligence(
        config.supabaseUrl,
        config.publishableKey,
        provider,
        config.model,
      ),
      schedule: createScheduleIntelligence(
        config.supabaseUrl,
        config.publishableKey,
        provider,
        config.model,
      ),
      retrieveKnowledge,
      store: secretKey
        ? createChatStore({ ...settings, secretKey })
        : undefined,
      chat: createEngine(
        provider,
        config.model,
        config.inputTokens,
        config.outputTokens,
      ),
      async verifyUser(token: string, signal: AbortSignal) {
        const response = await fetch(
          new URL('/auth/v1/user', config.supabaseUrl),
          {
            headers: {
              apikey: config.publishableKey,
              Authorization: 'Bearer ' + token,
            },
            redirect: 'error',
            signal,
          },
        )
        if ([400, 401, 403].includes(response.status)) return null
        if (!response.ok) throw new ChatError('provider_unavailable')

        const user: unknown = await response.json()
        if (
          !user ||
          typeof user !== 'object' ||
          !('id' in user) ||
          typeof user.id !== 'string'
        ) {
          throw new ChatError('provider_unavailable')
        }
        return user.id.toLowerCase()
      },
    }
  } catch {
    console.error('Проверь серверные переменные Supabase и GigaChat.')
    return undefined
  }
}

const dependencies = await loadDependencies()
if (production && !dependencies) process.exit(1)

const port = Number(
  production ? process.env.PORT : (process.env.ASSISTANT_PORT ?? 8787),
)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(
    (production ? 'PORT' : 'ASSISTANT_PORT') +
      ' должен быть целым числом от 1 до 65535.',
  )
  process.exit(1)
}

const host = production ? '0.0.0.0' : '127.0.0.1'
const hostedName = production
  ? process.env.RENDER_EXTERNAL_HOSTNAME?.toLowerCase()
  : undefined
if (
  production &&
  !hostedName?.match(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.onrender\.com$/)
) {
  console.error('Production требует RENDER_EXTERNAL_HOSTNAME с адресом Render.')
  process.exit(1)
}
const server = createAssistantServer(
  dependencies,
  dependencies?.allowedOrigins ?? new Set(),
  hostedName,
)
server.on('error', () => {
  console.error(
    'Не удалось запустить локальный сервер ассистента. Проверь порт.',
  )
  process.exitCode = 1
})
server.listen(port, host, () => {
  console.log(
    'API ассистента слушает http://' +
      host +
      ':' +
      port +
      '/api/assistant/chat',
  )
})

function shutdown() {
  void server.shutdown().catch(() => {
    process.exitCode = 1
  })
}

process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)

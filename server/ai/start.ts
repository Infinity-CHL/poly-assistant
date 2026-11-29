import { createCrossDomainTools } from './cross-domain.ts'
import { loadAssistantConfig, loadGigaChatConfig } from './config.ts'
import { createEngine } from './engine.ts'
import { createAssistantServer } from './http.ts'
import { createGigaChatClient } from './providers/gigachat.ts'
import { createKnowledgeRetrieval } from './knowledge/rag.ts'
import { createScheduleIntelligence } from './schedule/intelligence.ts'
import { createTaskActionProposer } from './student/task-actions.ts'
import { createStudentIntelligence } from './student/intelligence.ts'
import { createChatStore } from './store.ts'
import { ChatError } from './types.ts'

function loadDependencies() {
  try {
    const config = loadAssistantConfig()
    const provider = createGigaChatClient(loadGigaChatConfig())
    const { secretKey, ...settings } = config
    if (!secretKey)
      console.error(
        'Укажи серверный SUPABASE_SECRET_KEY в .env.server.local для истории чата.',
      )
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
    console.error('Проверь параметры Supabase и GigaChat в .env.server.local.')
    return undefined
  }
}

const dependencies = loadDependencies()
const port = Number(process.env.ASSISTANT_PORT ?? 8787)
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('ASSISTANT_PORT должен быть целым числом от 1 до 65535.')
  process.exit(1)
}

const host = '127.0.0.1'
const server = createAssistantServer(
  dependencies,
  dependencies?.allowedOrigins ?? new Set(),
)
server.on('error', () => {
  console.error(
    'Не удалось запустить локальный сервер ассистента. Проверь порт.',
  )
  process.exitCode = 1
})
server.listen(port, host, () => {
  console.log(
    'Локальный API ассистента — http://' +
      host +
      ':' +
      port +
      '/api/assistant/chat',
  )
})

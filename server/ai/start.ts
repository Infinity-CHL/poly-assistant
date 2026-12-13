import { createSchedulePool } from '../schedule/connection.ts'
import {
  scheduleSyncInterval,
  startScheduleAutoSync,
} from '../schedule/auto-sync.ts'
import { createOnDemandSchedule } from '../schedule/on-demand.ts'
import { officialArchiveSource } from '../schedule/official-archive.ts'
import { productionAccessIssue } from './access.ts'
import { createSupabaseVerifier } from './supabase-auth.ts'
import { createCrossDomainTools } from './cross-domain.ts'
import { loadAssistantConfig, loadGigaChatConfig } from './config.ts'
import { routeProvider } from './model-routing.ts'
import { createEngine } from './engine.ts'
import { createAssistantServer } from './http.ts'
import { GigaChatError, createGigaChatClient } from './providers/gigachat.ts'
import { createKnowledgeRetrieval } from './knowledge/rag.ts'
import { createScheduleIntelligence } from './schedule/intelligence.ts'
import {
  createTaskActionProposer,
  createTaskIntentResolver,
} from './student/task-actions.ts'
import { createStudentIntelligence } from './student/intelligence.ts'
import { createChatStore } from './store.ts'

const production = process.argv.includes('--production')

async function loadDependencies() {
  try {
    const config = loadAssistantConfig()
    const gigaChat = createGigaChatClient({
      ...loadGigaChatConfig(),
      maxRequestBytes: config.maxRequestBytes,
    })
    const accessIssue = production
      ? productionAccessIssue(config.access, config.ownerId, process.env)
      : null
    if (accessIssue) {
      console.error(accessIssue)
      return undefined
    }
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
      const [supabase, gigaChatProbe] = await Promise.allSettled([
        fetch(new URL('/auth/v1/settings', config.supabaseUrl), {
          headers: { apikey: config.publishableKey },
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        }).then(async (response) => {
          await response.body?.cancel()
          if (!response.ok) throw new Error('Supabase unavailable')
        }),
        gigaChat.listModels().then((models) => {
          if (
            Object.values(config.routing).some(({ id }) => !models.includes(id))
          )
            throw new Error('Model unavailable')
        }),
      ])
      console.info('Проверка egress Supabase HTTPS — ' + supabase.status)
      console.info(
        'Проверка egress GigaChat OAuth и модели — ' + gigaChatProbe.status,
      )
      if (
        gigaChatProbe.status === 'rejected' &&
        gigaChatProbe.reason instanceof GigaChatError
      )
        console.error(gigaChatProbe.reason.message)
      if (
        supabase.status !== 'fulfilled' ||
        gigaChatProbe.status !== 'fulfilled'
      )
        return undefined
    }
    const provider = routeProvider('gigachat', gigaChat, config.routing)
    const retrieveKnowledge = createKnowledgeRetrieval(
      config.supabaseUrl,
      config.publishableKey,
    )
    const taskProposalBatch =
      process.env.ASSISTANT_TASK_PROPOSALS_V2_ENABLED === 'true'
    return {
      ...settings,
      taskProposalBatch,
      interpretTask: createTaskIntentResolver(
        provider,
        config.routing.tools.id,
        taskProposalBatch,
      ),
      taskActions:
        secretKey && process.env.ASSISTANT_TASK_ACTIONS_ENABLED === 'true'
          ? createTaskActionProposer(config.supabaseUrl, config.publishableKey, provider, config.routing.tools.id)
          : undefined,
      crossDomain: createCrossDomainTools(
        config.supabaseUrl,
        config.publishableKey,
        provider,
        config.routing.tools.id,
        retrieveKnowledge,
      ),
      student: createStudentIntelligence(
        config.supabaseUrl,
        config.publishableKey,
        provider,
        config.routing.tools.id,
      ),
      schedule: createScheduleIntelligence(
        config.supabaseUrl,
        config.publishableKey,
        provider,
        config.routing.tools.id,
      ),
      retrieveKnowledge,
      store: secretKey
        ? createChatStore({
            ...settings,
            secretKey,
            taskProposalBatch,
            recordApiTiming:
              process.env.ASSISTANT_USAGE_METRICS_ENABLED === 'true',
          })
        : undefined,
      chat: createEngine(
        provider,
        config.routing.chat.id,
        config.inputTokens,
        config.outputTokens,
      ),
      verifyUser: createSupabaseVerifier(config),
      ...(process.env.ASSISTANT_GUEST_ENABLED === 'true' && {
        verifyGuest: createSupabaseVerifier(config, true),
      }),
    }
  } catch {
    console.error('Проверь серверные переменные Supabase и GigaChat.')
    return undefined
  }
}

function loadScheduleImport() {
  if (process.env.SCHEDULE_DYNAMIC_IMPORT_ENABLED !== 'true') return undefined
  try {
    const config = loadAssistantConfig()
    const intervalMs =
      process.env.SCHEDULE_AUTO_SYNC_ENABLED === 'true'
        ? scheduleSyncInterval(process.env.SCHEDULE_AUTO_SYNC_INTERVAL_HOURS)
        : null
    const pool = createSchedulePool(process.env.SCHEDULE_DATABASE_URL)
    const { ensure, syncDue } = createOnDemandSchedule(
      pool,
      officialArchiveSource(),
    )
    let stopSync: (() => Promise<void>) | undefined
    return {
      allowedOrigins: config.allowedOrigins,
      verifyUser: createSupabaseVerifier(config),
      ensure,
      startSync() {
        if (intervalMs === null) return
        stopSync = startScheduleAutoSync(syncDue, intervalMs, () =>
          console.error('Сбой фоновой синхронизации расписания.'),
        )
      },
      async close() {
        await stopSync?.()
        await pool.end()
      },
    }
  } catch {
    console.error('Импорт расписания отключён. Проверь серверные параметры.')
    return undefined
  }
}

const scheduleImport = loadScheduleImport()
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
  dependencies?.allowedOrigins ?? scheduleImport?.allowedOrigins ?? new Set(),
  hostedName,
  scheduleImport,
  production && process.env.ASSISTANT_REQUEST_LOGS_ENABLED !== 'false'
    ? (event) => console.info(JSON.stringify(event))
    : undefined,
)
server.on('error', () => {
  console.error(
    'Не удалось запустить локальный сервер ассистента. Проверь порт.',
  )
  process.exitCode = 1
})
server.listen(port, host, () => {
  scheduleImport?.startSync()
  console.log(
    'API ассистента слушает http://' +
      host +
      ':' +
      port +
      '/api/assistant/chat',
  )
})

function shutdown() {
  void server
    .shutdown()
    .then(() => scheduleImport?.close())
    .catch(() => {
      process.exitCode = 1
    })
}

process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)

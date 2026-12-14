import { independentQuestions } from './independent-questions.ts'
import { ScheduleError } from '../schedule/contract.ts'
import type { createOnDemandSchedule } from '../schedule/on-demand.ts'
import { assistantRole, type AssistantAccess } from './access.ts'
import { createAssistantQueue } from './queue.ts'
import { observeAssistantRequest, type ReportRequest } from './observability.ts'
import { withProviderTurn, type ProviderAccounting } from './provider-turn.ts'
import { uuidPattern } from '../../src/shared/lib/task-action.ts'
import { once } from 'node:events'
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http'
import { mayNeedPrevious, resolveFollowUp } from './follow-up.ts'
import type { createCrossDomainTools } from './cross-domain.ts'
import {
  readTaskActionRequest,
  readTurn,
  unsupportedAction,
  unsupportedExternalAction,
} from './context.ts'
import type { createEngine } from './engine.ts'
import {
  object,
  readAssistantMetadata,
  type AssistantMetadata,
} from '../../src/shared/lib/assistant-response.ts'
import {
  academicGuidance,
  academicPolicyIntent,
  asksUniversityKnowledge,
  internationalClarification,
  internationalFollowUp,
  internationalKnowledgeIntent,
  type createKnowledgeRetrieval,
} from './knowledge/rag.ts'
import {
  taskCommand,
  taskClarification,
  resolveTaskCommand,
  cancelsTaskDraft,
  hasMultipleTaskCommands,
  taskCommandList,
  needsSemanticTaskIntent,
  type createTaskIntentResolver,
  type createTaskActionProposer,
} from './student/task-actions.ts'
import { campusAnswer, campusIntent } from './student/campuses.ts'
import type { createStudentIntelligence } from './student/intelligence.ts'
import type { createScheduleIntelligence } from './schedule/intelligence.ts'
import type { ChatStore } from './store.ts'
import {
  ChatError,
  type ChatErrorCode,
  type ChatEvent,
  type FinalStatus,
} from './types.ts'

interface AssistantDependencies {
  ownerId: string
  access?: AssistantAccess
  queueSize?: number
  queueWaitMs?: number
  messageChars: number
  verifyUser: (token: string, signal: AbortSignal) => Promise<string | null>
  verifyGuest?: AssistantDependencies['verifyUser']
  chat: ReturnType<typeof createEngine>
  store?: ChatStore
  retrieveKnowledge?: ReturnType<typeof createKnowledgeRetrieval>
  schedule?: ReturnType<typeof createScheduleIntelligence>
  student?: ReturnType<typeof createStudentIntelligence>
  crossDomain?: ReturnType<typeof createCrossDomainTools>
  taskActions?: ReturnType<typeof createTaskActionProposer>
  interpretTask?: ReturnType<typeof createTaskIntentResolver>
  taskProposalBatch?: boolean
}

const errors: Record<ChatErrorCode, readonly [number, string]> = {
  unauthorized: [401, 'Войди в аккаунт, чтобы открыть чат.'],
  forbidden: [403, 'У этого запроса нет доступа к чату.'],
  invalid_request: [400, 'Проверь формат и размер сообщения.'],
  rate_limited: [429, 'Дождись окончания генерации.'],
  guest_quota_exceeded: [429, 'Лимит гостевого режима исчерпан. Зарегистрируйся, чтобы продолжить.'],
  guest_session_unavailable: [403, 'Гостевой доступ недоступен или истёк.'],
  quota_exceeded: [429, 'Дневной лимит исчерпан. Попробуй завтра.'],
  server_quota_exceeded: [
    429,
    'Общий дневной лимит ассистента исчерпан. Попробуй завтра.',
  ],
  model_quota_exceeded: [
    429,
    'Дневной лимит модели исчерпан. Попробуй завтра.',
  ],
  queue_full: [503, 'Очередь ассистента заполнена. Попробуй чуть позже.'],
  queue_timeout: [504, 'Время ожидания в очереди истекло. Попробуй снова.'],
  timeout: [504, 'Поли не успел ответить. Попробуй снова.'],
  provider_unavailable: [503, 'Поли временно не может ответить.'],
  missing_configuration: [503, 'Чат пока недоступен.'],
  chat_not_found: [404, 'Диалог не найден.'],
  chat_limit: [
    409,
    'Достигнут лимит диалогов. Можно удалить ненужный диалог или продолжить существующий.',
  ],
  message_limit: [
    409,
    'Достигнут лимит сообщений в этом диалоге. Начни новый чат.',
  ],
  context_limit: [400, 'Сократи сообщение и попробуй снова.'],
  storage_unavailable: [503, 'Не удалось сохранить диалог. Попробуй позже.'],
}

function json(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
  })
  response.end(JSON.stringify(body))
}

function errorCode(error: unknown): ChatErrorCode {
  if (error instanceof ChatError) return error.code
  return error instanceof Error && error.name === 'TimeoutError'
    ? 'timeout'
    : 'provider_unavailable'
}

const bodyLimit = 32 * 1024
const maxPendingVerifications = 12

function assertBodyHeaders(request: IncomingMessage) {
  if (
    request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !==
      'application/json' ||
    Number(request.headers['content-length']) > bodyLimit
  )
    throw new ChatError('invalid_request')
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.length
    if (size > bodyLimit) throw new ChatError('invalid_request')
    chunks.push(bytes)
  }
  try {
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)),
    )
  } catch {
    throw new ChatError('invalid_request')
  }
}

export function createAssistantServer(
  deps: AssistantDependencies | undefined,
  allowedOrigins: ReadonlySet<string>,
  hostedName?: string,
  scheduleImport?: {
    verifyUser: AssistantDependencies['verifyUser']
    ensure: ReturnType<typeof createOnDemandSchedule>['ensure']
  },
  reportRequest?: ReportRequest,
) {
  let draining = false
  let pendingVerifications = 0
  let shutdownPromise: Promise<void> | undefined
  const queue = createAssistantQueue(
    deps?.queueSize ?? 8,
    deps?.queueWaitMs ?? 45_000,
  )

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const requestStarted = performance.now()
    const observation = request.method === 'POST'
      ? observeAssistantRequest(request.url, reportRequest)
      : undefined
    if (observation) {
      response.setHeader('X-Request-ID', observation.requestId)
      response.once('finish', () => observation.finish(response.statusCode))
      response.once('close', () => observation.finish(response.statusCode, !response.writableFinished))
    }
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'",
    )
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('X-Frame-Options', 'DENY')
    response.setHeader('Referrer-Policy', 'no-referrer')
    response.setHeader(
      'Permissions-Policy',
      'microphone=(), camera=(), geolocation=()',
    )
    response.setHeader('Vary', 'Origin')
    const disconnect = new AbortController()
    response.once('close', () => {
      if (!response.writableFinished) disconnect.abort()
    })
    function emit(event: ChatEvent) {
      if (event.type === 'end') observation?.end(event.status, event.code)
      if (!response.destroyed)
        return response.write('data: ' + JSON.stringify(event) + '\n\n')
      return false
    }

    const cancellation = new AbortController()
    let heartbeat: ReturnType<typeof setInterval> | undefined
    function openStream() {
      if (response.headersSent || response.destroyed) return
      response.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'X-Accel-Buffering': 'no',
      })
      response.flushHeaders()
      heartbeat = setInterval(() => {
        if (!response.destroyed && !response.writableNeedDrain)
          response.write(': keep-alive\n\n')
      }, 15_000)
    }

    try {
      const host = request.headers.host?.toLowerCase() ?? ''
      if (
        !/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host) &&
        (!hostedName || (host !== hostedName && host !== hostedName + ':443'))
      )
        throw new ChatError('forbidden')
      const origin = request.headers.origin
      if (origin) {
        if (!allowedOrigins.has(origin)) throw new ChatError('forbidden')
        response.setHeader('Access-Control-Allow-Origin', origin)
        response.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST')
        if (observation) response.setHeader('Access-Control-Expose-Headers', 'X-Request-ID')
        response.setHeader(
          'Access-Control-Allow-Headers',
          'Authorization, Content-Type',
        )
      }

      if (
        request.url === '/healthz' &&
        (request.method === 'GET' || request.method === 'HEAD')
      ) {
        const ready = !draining && Boolean(deps?.store)
        return json(response, ready ? 200 : 503, {
          status: ready ? 'ok' : 'unavailable',
        })
      }
      if (draining) throw new ChatError('provider_unavailable')
      const stop = request.url === '/api/assistant/chat/stop'
      const action = request.url === '/api/assistant/actions/decide'
      const importsSchedule = request.url === '/api/schedule/import'
      const quota = request.url === '/api/assistant/quota'
      if (
        !stop &&
        !action &&
        !quota &&
        !importsSchedule &&
        request.url !== '/api/assistant/chat'
      ) {
        return json(response, 404, {
          code: 'invalid_request',
          message: 'Маршрут не найден.',
        })
      }
      if (request.method === 'OPTIONS' && origin) {
        response.writeHead(204)
        return response.end()
      }
      if (request.method !== 'POST') {
        response.setHeader('Allow', 'POST, OPTIONS')
        return json(response, 405, {
          code: 'invalid_request',
          message: 'Используй POST.',
        })
      }

      const token =
        /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
          request.headers.authorization ?? '',
        )?.[1]
      if (!token) throw new ChatError('unauthorized')
      const verifier = importsSchedule
        ? scheduleImport?.verifyUser
        : deps?.verifyUser
      if (!verifier) throw new ChatError('missing_configuration')
      assertBodyHeaders(request)
      if (pendingVerifications >= maxPendingVerifications) {
        response.setHeader('Retry-After', '5')
        throw new ChatError('provider_unavailable')
      }
      pendingVerifications++
      let owner: string | null
      let guest = false
      try {
        const signal = AbortSignal.any([disconnect.signal, AbortSignal.timeout(5_000)])
        owner = await verifier(token, signal)
        if (!owner && !importsSchedule && deps?.verifyGuest) {
          owner = await deps.verifyGuest(token, signal)
          guest = Boolean(owner)
        }
      } finally {
        pendingVerifications--
      }
      if (!owner) throw new ChatError('unauthorized')
      if (importsSchedule && scheduleImport) {
        const input = await readBody(request)
        if (
          !input ||
          typeof input !== 'object' ||
          !('groupId' in input) ||
          typeof input.groupId !== 'string' ||
          !uuidPattern.test(input.groupId) ||
          ('refresh' in input && typeof input.refresh !== 'boolean')
        )
          throw new ChatError('invalid_request')
        try {
          const state = await scheduleImport.ensure(
            owner,
            input.groupId,
            'refresh' in input && input.refresh === true,
          )
          return json(response, 200, state)
        } catch (error) {
          if (
            error instanceof ScheduleError &&
            error.code === 'group_forbidden'
          )
            throw new ChatError('forbidden')
          throw error
        }
      }
      if (!deps) throw new ChatError('missing_configuration')
      const role = guest ? 'guest' : assistantRole(owner, deps.ownerId, deps.access)
      if (!role) throw new ChatError('forbidden')
      const recordTiming = deps.store?.recordApiTiming
      if (request.url === '/api/assistant/chat' && recordTiming) {
        response.once('finish', () => {
          const elapsedMs = Math.round(performance.now() - requestStarted)
          if (elapsedMs <= 300_000)
            void recordTiming(elapsedMs).catch(() => undefined)
        })
      }

      const input = await readBody(request)
      if (draining) throw new ChatError('provider_unavailable')
      if (quota || guest) {
        if (!deps.store?.quota) throw new ChatError('missing_configuration')
        const remaining = await deps.store.quota(owner, role)
        if (quota) return json(response, 200, { remaining })
      }
      if (stop) {
        if (
          !input ||
          typeof input !== 'object' ||
          !('attemptId' in input) ||
          typeof input.attemptId !== 'string' ||
          !uuidPattern.test(input.attemptId)
        ) {
          throw new ChatError('invalid_request')
        }
        queue.cancel(owner, input.attemptId)
        response.writeHead(204)
        return response.end()
      }

      if (action) {
        if (!deps.taskActions || !deps.store?.decideTaskAction)
          throw new ChatError('missing_configuration')
        const decision = readTaskActionRequest(input)
        if (decision.revised && !deps.taskProposalBatch)
          throw new ChatError('invalid_request')
        const metadata = await deps.store.decideTaskAction(owner, decision)
        return json(response, 200, { metadata })
      }

      const turn = readTurn(input, deps.messageChars)
      const language = turn.language ?? 'ru'
      if (!deps.store) throw new ChatError('missing_configuration')
      const waitingSignal = AbortSignal.any([
        disconnect.signal,
        cancellation.signal,
      ])
      let queued = false
      const release = await queue.acquire(
        { owner, attempt: turn.attemptId, cancel: cancellation },
        waitingSignal,
        () => {
          queued = true
          openStream()
          emit({ type: 'queued' })
        },
      )
      try {
        waitingSignal.throwIfAborted()
        const deadline = AbortSignal.timeout(90_000)
        const signal = AbortSignal.any([waitingSignal, deadline])
        if (guest && queued) {
          if (!deps.store.quota) throw new ChatError('missing_configuration')
          await deps.store.quota(owner, role)
          waitingSignal.throwIfAborted()
        }
        const saved = await deps.store.begin(owner, turn, role)
        if (!response.destroyed) {
          openStream()
          emit({
            type: 'start',
            chatId: saved.chatId,
            answerId: saved.answerId,
          })
        }
        if (!saved.run) {
          if (saved.text) emit({ type: 'delta', text: saved.text })
          emit({
            type: 'end',
            status: saved.status === 'pending' ? 'interrupted' : saved.status,
            metadata: saved.status === 'completed' ? saved.metadata : undefined,
          })
          return response.end()
        }

        const accounting: ProviderAccounting = {
          async begin(provider, model, dailyTokens) {
            if (!deps.store?.beginModel)
              throw new ChatError('missing_configuration')
            await deps.store.beginModel(
              owner,
              turn.attemptId,
              provider,
              model,
              dailyTokens,
            )
          },
        }
        let metadata: AssistantMetadata | undefined
        let text = ''
        let status: FinalStatus = 'completed'
        let code: ChatErrorCode | undefined
        try {
          signal.throwIfAborted()
          const query = saved.history.at(-1)?.content ?? ''
          const { chat, retrieveKnowledge, schedule, student, crossDomain } =
            deps
          const command = taskCommand(query)
          const { taskActions, interpretTask, taskProposalBatch } = deps
          const accessToken = token
          const verifiedOwner = owner
          const previous =
            !turn.newChat &&
            (mayNeedPrevious(query) ||
              Boolean(
                taskActions &&
                (command ||
                  query.length <= 260 ||
                  taskClarification(query) ||
                  needsSemanticTaskIntent(query, true) ||
                  hasMultipleTaskCommands(query)),
              ))
              ? await deps.store?.previous?.(verifiedOwner, turn, signal)
              : undefined
          const followUp = resolveFollowUp(query, previous, new Date(), language)
          async function* answer() {
            if (taskActions && (previous?.metadata?.context.taskDraft || previous?.metadata?.context.taskChange) && cancelsTaskDraft(query)) {
              yield language === 'en' ? 'Task draft cancelled.' : 'Черновик задачи отменён.'
              return
            }
            const questions = independentQuestions(query)
            if (questions) {
              const results = []
              const educational: string[] = []
              let context = previous?.metadata?.context
              for (const question of questions.slice(0, 4)) {
                signal.throwIfAborted()
                const action = taskCommand(question) || needsSemanticTaskIntent(question) ||
                  unsupportedExternalAction(question, language)
                if (action) {
                  results.push({ text: language === 'en'
                    ? 'Send the action separately so you can review and confirm it.'
                    : 'Отправь действие отдельно, чтобы его можно было проверить и подтвердить.',
                  })
                  continue
                }
                const result = await (async () => {
                  if (academicPolicyIntent(question) || asksUniversityKnowledge(question)) {
                    return retrieveKnowledge?.(accessToken, question, signal, undefined, language)
                  }
                  return (await crossDomain?.(verifiedOwner, accessToken, question, signal, language, context)) ??
                    (await student?.(verifiedOwner, accessToken, question, signal, undefined, language)) ??
                    (await schedule?.(verifiedOwner, accessToken, question, signal, context, undefined, language))
                })().catch(() => undefined)
                signal.throwIfAborted()
                if (result?.metadata?.context.date) context = result.metadata.context
                if (!result && /^(?:объясни|составь (?:учебный )?план|explain|make a (?:study |preparation )?plan)(?!\p{L})/iu.test(question)) {
                  educational.push(question)
                  continue
                }
                results.push(result ?? { text: language === 'en'
                  ? 'I couldn’t verify an answer. Send this question separately.'
                  : 'Не удалось подтвердить ответ. Отправь этот вопрос отдельно.',
                })
              }
              const recorded = results.flatMap((result) => 'metadata' in result && result.metadata ? [result.metadata] : [])
              if (recorded.length) metadata = {
                blocks: recorded.flatMap((result) => result.blocks).slice(0, 12),
                sources: [...new Map(recorded.flatMap((result) => result.sources).map((source) => [source.url, source])).values()].slice(0, 12),
                context: recorded.length === 1 ? recorded[0]!.context : context ?? {},
              }
              if (results.length) yield results.map(({ text }, index) => String(index + 1) + '. ' + text).join('\n\n')
              if (educational.length) {
                if (results.length) yield '\n\n'
                const instruction = language === 'en'
                  ? 'Answer these educational questions only. Do not infer university records.\n'
                  : 'Ответь только на эти учебные вопросы. Не предполагай никаких данных об университете.\n'
                try {
                  yield* chat([{ role: 'user', content: instruction + educational.join('\n') }], signal, language)
                } catch {
                  signal.throwIfAborted()
                  yield language === 'en' ? '\n\nThe educational part is temporarily unavailable.' : '\n\nУчебную часть пока не удалось подготовить.'
                }
              }
              if (questions.length > results.length + educational.length) yield language === 'en'
                ? '\n\nSend the remaining questions in a new message.'
                : '\n\nОтправь оставшиеся вопросы в новом сообщении.'
              return
            }
            // Unsupported external actions remain read-only. Task commands produce proposals.
            const external = unsupportedExternalAction(query, language)
            if (external) {
              yield external
              return
            }
            const policy = command ? undefined : academicPolicyIntent(query)
            if (policy) {
              const ground = await retrieveKnowledge?.(accessToken, query, signal, undefined, language).catch(() => undefined)
              signal.throwIfAborted()
              metadata = ground?.metadata
              yield ground?.text ?? academicGuidance(policy, language)
              return
            }
            const refusal = unsupportedAction(query, language)
            if (
              taskActions &&
              !taskProposalBatch &&
              hasMultipleTaskCommands(query)
            ) {
              yield (language === 'en' ? "I see several task actions. Send them separately so you can confirm each one." : 'Я вижу несколько действий с задачами. Отправь их отдельно, чтобы у каждого было своё подтверждение.')
              return
            }
            const parsed = resolveTaskCommand(query, previous, command)
            const internationalReference = internationalFollowUp(query, previous?.metadata?.context.document)
            if (!parsed && (internationalReference || internationalKnowledgeIntent(query))) {
              const reference = internationalReference ? { id: internationalReference } : undefined
              const ground = await retrieveKnowledge?.(accessToken, query, signal, reference, language).catch(() => undefined)
              signal.throwIfAborted()
              metadata = ground?.metadata
              yield ground?.text ?? internationalClarification(language)
              return
            }
            const planned = taskProposalBatch
              ? taskCommandList(query)
              : undefined
            const interpret =
              !parsed &&
              !planned &&
              taskActions &&
              interpretTask &&
              needsSemanticTaskIntent(
                query,
                previous?.metadata?.context.topic === 'tasks' ||
                  Boolean(previous?.metadata?.context.taskIds?.length),
              )
                ? interpretTask
                : undefined
            const requested = parsed
              ? [parsed]
              : (planned ?? (await interpret?.(query, previous, signal)))
            if (taskActions && requested?.length) {
              const actions = []
              let proposalText = ''
              for (const command of requested) {
                const proposal = await taskActions(
                  verifiedOwner,
                  accessToken,
                  command,
                  previous,
                  signal,
                  language,
                )
                const card = proposal.metadata?.taskAction
                if (!card) {
                  metadata =
                    requested.length === 1 ? proposal.metadata : undefined
                  yield proposal.text
                  return
                }
                actions.push(
                  taskProposalBatch &&
                    ['create_task', 'update_task'].includes(card.kind)
                    ? { ...card, editable: true as const }
                    : card,
                )
                metadata = proposal.metadata
                proposalText = proposal.text
              }
              if (actions.length === 1 && metadata) {
                metadata = { ...metadata, taskAction: actions[0] }
                yield proposalText
                return
              }
              const keys = actions.map((card) =>
                card.kind === 'create_task'
                  ? JSON.stringify([
                      card.after?.title.toLowerCase(),
                      card.after?.dueAt,
                    ])
                  : object(card).taskId,
              )
              if (
                new Set(keys).size !== actions.length ||
                keys.some((key) => !key)
              ) {
                metadata = undefined
                yield (language === 'en' ? "Several actions target the same task. Which result do you want?" : 'Несколько действий относятся к одной задаче. Уточни, какой результат нужен.')
                return
              }
              metadata = {
                blocks: [],
                sources: [],
                context: { topic: 'tasks' },
                taskActions: actions,
              }
              yield (language === 'en' ? "Review the tasks. You can confirm or cancel each card separately." : 'Проверь задачи. Каждую карточку можно подтвердить или отменить отдельно.')
              return
            }
            if (interpret) {
              yield (language === 'en' ? "Which task and action do you mean? For example, “Add a task called Network report, due Friday.”" : 'Уточни, какое действие нужно выполнить и с какой задачей. Например: «Добавь задачу „Отчёт по сетям“ до пятницы».')
              return
            }
            if (refusal || command) {
              yield (
                refusal ??
                (language === 'en' ? "Task actions are unavailable in chat. Open Tasks instead." : 'Действия с задачами через чат пока недоступны. Открой раздел «Задачи».')
              )
              return
            }
            const room = campusIntent(query)
            if (room?.roomLookup && followUp?.kind !== 'schedule') {
              const answer = campusAnswer(room, language)
              metadata = answer.metadata
              yield answer.text
              return
            }
            const combined = await crossDomain?.(
              verifiedOwner,
              accessToken,
              query,
              signal,
              language,
              previous?.metadata?.context,
            )
            if (combined) {
              metadata = combined.metadata
              yield combined.text
              return
            }
            if (followUp?.kind === 'clarify') {
              yield followUp.text
              return
            }
            const result =
              followUp?.kind === 'student'
                ? await student?.(
                    verifiedOwner,
                    accessToken,
                    query,
                    signal,
                    followUp.input,
                    language,
                  )
                : followUp?.kind === 'schedule'
                  ? await schedule?.(
                      verifiedOwner,
                      accessToken,
                      query,
                      signal,
                      previous?.metadata?.context,
                      followUp,
                      language,
                    )
                  : followUp?.kind === 'document'
                    ? undefined
                    : ((await student?.(
                        verifiedOwner,
                        accessToken,
                        query,
                        signal,
                        undefined,
                        language,
                      )) ??
                      (await schedule?.(
                        verifiedOwner,
                        accessToken,
                        query,
                        signal,
                        undefined,
                        undefined,
                        language,
                      )))
            if (result) {
              metadata = result.metadata
              yield result.text
              return
            }
            if (
              !retrieveKnowledge ||
              (followUp?.kind !== 'document' && !asksUniversityKnowledge(query))
            ) {
              yield* chat(saved.history, signal, turn.language)
              return
            }
            const ground = await retrieveKnowledge(
              accessToken,
              query,
              signal,
              followUp?.kind === 'document' ? followUp.reference : undefined,
              language,
            ).catch(() => null)
            signal.throwIfAborted()
            if (ground === null) {
              yield (language === 'en' ? "I couldn’t check the knowledge base. Try later or open Documents." : 'Не получилось проверить университетскую базу знаний. Попробуй позже или открой раздел «Документы».')
              return
            }
            if (!ground) {
              yield (language === 'en' ? "I couldn’t find a verified entry for this question. Tell me which document or procedure you need and I’ll look for relevant instructions." : 'В проверенной базе знаний не нашлось материала по этому вопросу. Если уточнишь, какая справка или процедура нужна, я попробую найти подходящую инструкцию.')
              return
            }
            metadata = ground.metadata
            yield ground.text
          }

          await withProviderTurn(async () => {
            for await (const chunk of answer()) {
              signal.throwIfAborted()
              const delta = chunk.replaceAll('\0', '')
              if (text.length + delta.length > 16_000)
                throw new ChatError('provider_unavailable')
              text += delta
              if (delta && !emit({ type: 'delta', text: delta }))
                await once(response, 'drain', { signal })
            }
            signal.throwIfAborted()
            if (!text.trim()) throw new ChatError('provider_unavailable')
          }, accounting)
        } catch (error) {
          status =
            cancellation.signal.aborted || disconnect.signal.aborted
              ? 'interrupted'
              : 'error'
          code =
            status === 'error'
              ? deadline.aborted
                ? 'timeout'
                : errorCode(error)
              : undefined
        }
        if (status !== 'completed') metadata = undefined
        observation?.usage(accounting.actualTokens)
        await deps.store.finish(
          owner,
          turn,
          saved.answerId,
          status,
          text,
          metadata,
          accounting.actualTokens,
        )
        emit({
          type: 'end',
          status,
          code,
          metadata:
            metadata?.taskAction || metadata?.taskActions
              ? readAssistantMetadata(metadata)
              : metadata,
        })
        response.end()
      } finally {
        release()
      }
    } catch (error) {
      if (response.destroyed) return
      const code = errorCode(error)
      observation?.end(cancellation.signal.aborted ? 'interrupted' : 'error', code)
      if (response.headersSent) {
        emit(
          cancellation.signal.aborted
            ? { type: 'end', status: 'interrupted' }
            : { type: 'end', status: 'error', code },
        )
        response.end()
        return
      }
      const [status, message] = errors[code]
      if (!request.complete || !request.readableEnded)
        response.setHeader('Connection', 'close')
      json(response, status, { code, message })
    } finally {
      clearInterval(heartbeat)
    }
  }

  const server = createServer(
    {
      headersTimeout: 10_000,
      requestTimeout: 15_000,
      connectionsCheckingInterval: 1_000,
    },
    (request, response) => {
      void handle(request, response)
    },
  )

  return Object.assign(server, {
    shutdown() {
      shutdownPromise ??= new Promise<void>((resolve, reject) => {
        draining = true
        const deadline = setTimeout(() => server.closeAllConnections(), 25_000)
        deadline.unref()
        server.close((error) => {
          clearTimeout(deadline)
          if (error) reject(error)
          else resolve()
        })
        queue.shutdown()
      })
      return shutdownPromise
    },
  })
}

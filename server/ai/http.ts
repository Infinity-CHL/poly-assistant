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
  readAssistantMetadata,
  type AssistantMetadata,
} from '../../src/shared/lib/assistant-response.ts'
import {
  asksUniversityKnowledge,
  type createKnowledgeRetrieval,
} from './knowledge/rag.ts'
import {
  taskCommand,
  taskClarification,
  type createTaskActionProposer,
} from './student/task-actions.ts'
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
  messageChars: number
  verifyUser: (token: string, signal: AbortSignal) => Promise<string | null>
  chat: ReturnType<typeof createEngine>
  store?: ChatStore
  retrieveKnowledge?: ReturnType<typeof createKnowledgeRetrieval>
  schedule?: ReturnType<typeof createScheduleIntelligence>
  student?: ReturnType<typeof createStudentIntelligence>
  crossDomain?: ReturnType<typeof createCrossDomainTools>
  taskActions?: ReturnType<typeof createTaskActionProposer>
}

const errors: Record<ChatErrorCode, readonly [number, string]> = {
  unauthorized: [401, 'Войди в аккаунт, чтобы открыть чат.'],
  forbidden: [403, 'У этого запроса нет доступа к чату.'],
  invalid_request: [400, 'Проверь формат и размер сообщения.'],
  rate_limited: [429, 'Дождись окончания генерации.'],
  quota_exceeded: [429, 'Дневной лимит исчерпан. Попробуй завтра.'],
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

async function readBody(request: IncomingMessage): Promise<unknown> {
  if (
    request.headers['content-type']?.split(';')[0]?.trim().toLowerCase() !==
      'application/json' ||
    Number(request.headers['content-length']) > bodyLimit
  )
    throw new ChatError('invalid_request')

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
) {
  let draining = false
  let shutdownPromise: Promise<void> | undefined
  let active: { attemptId: string; cancel: AbortController } | undefined

  async function handle(request: IncomingMessage, response: ServerResponse) {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('Vary', 'Origin')
    const disconnect = new AbortController()
    response.once('close', () => {
      if (!response.writableFinished) disconnect.abort()
    })
    function emit(event: ChatEvent) {
      if (!response.destroyed)
        return response.write('data: ' + JSON.stringify(event) + '\n\n')
      return false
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
      if (!stop && !action && request.url !== '/api/assistant/chat') {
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
      if (!deps) throw new ChatError('missing_configuration')
      const owner = await deps.verifyUser(
        token,
        AbortSignal.any([disconnect.signal, AbortSignal.timeout(5_000)]),
      )
      if (!owner) throw new ChatError('unauthorized')
      if (owner !== deps.ownerId) throw new ChatError('forbidden')

      const input = await readBody(request)
      if (draining) throw new ChatError('provider_unavailable')
      if (stop) {
        if (
          !input ||
          typeof input !== 'object' ||
          !('attemptId' in input) ||
          typeof input.attemptId !== 'string'
        ) {
          throw new ChatError('invalid_request')
        }
        if (active?.attemptId === input.attemptId) active.cancel.abort()
        response.writeHead(204)
        return response.end()
      }

      if (action) {
        if (!deps.taskActions || !deps.store?.decideTaskAction)
          throw new ChatError('missing_configuration')
        const metadata = await deps.store.decideTaskAction(
          owner,
          readTaskActionRequest(input),
        )
        return json(response, 200, { metadata })
      }

      const turn = readTurn(input, deps.messageChars)
      if (!deps.store) throw new ChatError('missing_configuration')
      if (active) throw new ChatError('rate_limited')
      disconnect.signal.throwIfAborted()

      const cancellation = new AbortController()
      const deadline = AbortSignal.timeout(90_000)
      const signal = AbortSignal.any([
        disconnect.signal,
        cancellation.signal,
        deadline,
      ])
      active = { attemptId: turn.attemptId, cancel: cancellation }
      let heartbeat: ReturnType<typeof setInterval> | undefined
      try {
        const saved = await deps.store.begin(owner, turn)
        if (!response.destroyed) {
          response.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'X-Accel-Buffering': 'no',
          })
          response.flushHeaders()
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

        heartbeat = setInterval(() => {
          if (!response.destroyed && !response.writableNeedDrain)
            response.write(': keep-alive\n\n')
        }, 15_000)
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
          const taskActions = deps.taskActions
          const accessToken = token
          const verifiedOwner = owner
          const previous =
            !turn.newChat &&
            (mayNeedPrevious(query) ||
              Boolean(taskActions && (command || taskClarification(query))))
              ? await deps.store?.previous?.(verifiedOwner, turn, signal)
              : undefined
          const followUp = resolveFollowUp(query, previous, new Date())
          async function* answer() {
            // Unsupported external actions remain read-only. Task commands produce proposals.
            const refusal = unsupportedAction(query)
            const requested = command ?? taskClarification(query, previous)
            if (
              taskActions &&
              typeof requested === 'object' &&
              !unsupportedExternalAction(query)
            ) {
              const proposal = await taskActions(
                verifiedOwner,
                accessToken,
                requested,
                previous,
                signal,
              )
              metadata = proposal.metadata
              yield proposal.text
              return
            }
            if (refusal || command) {
              yield (
                refusal ??
                'Действия с задачами через чат пока недоступны. Открой раздел «Задачи».'
              )
              return
            }
            const combined = await crossDomain?.(
              verifiedOwner,
              accessToken,
              query,
              signal,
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
                  )
                : followUp?.kind === 'schedule'
                  ? await schedule?.(
                      verifiedOwner,
                      accessToken,
                      query,
                      signal,
                      previous?.metadata?.context,
                      followUp,
                    )
                  : followUp?.kind === 'document'
                    ? undefined
                    : ((await student?.(
                        verifiedOwner,
                        accessToken,
                        query,
                        signal,
                      )) ??
                      (await schedule?.(
                        verifiedOwner,
                        accessToken,
                        query,
                        signal,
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
              yield* chat(saved.history, signal)
              return
            }
            const ground = await retrieveKnowledge(
              accessToken,
              query,
              signal,
              followUp?.kind === 'document' ? followUp.reference : undefined,
            ).catch(() => null)
            signal.throwIfAborted()
            if (ground === null) {
              yield 'Не получилось проверить университетскую базу знаний. Попробуй позже или открой раздел «Документы».'
              return
            }
            if (!ground) {
              yield 'В проверенной базе знаний не нашлось материала по этому вопросу. Если уточнишь, какая справка или процедура нужна, я попробую найти подходящую инструкцию.'
              return
            }
            metadata = ground.metadata
            yield ground.text
          }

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
        await deps.store.finish(
          owner,
          turn,
          saved.answerId,
          status,
          text,
          metadata,
        )
        emit({
          type: 'end',
          status,
          code,
          metadata: metadata?.taskAction
            ? readAssistantMetadata(metadata)
            : metadata,
        })
        response.end()
      } finally {
        clearInterval(heartbeat)
        active = undefined
      }
    } catch (error) {
      if (response.destroyed) return
      const code = errorCode(error)
      if (response.headersSent) {
        emit({ type: 'end', status: 'error', code })
        response.end()
        return
      }
      const [status, message] = errors[code]
      if (!request.complete || !request.readableEnded)
        response.setHeader('Connection', 'close')
      json(response, status, { code, message })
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
        active?.cancel.abort()
      })
      return shutdownPromise
    },
  })
}

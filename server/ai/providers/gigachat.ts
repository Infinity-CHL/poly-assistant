import { readEventData } from '../../../src/shared/lib/event-stream.ts'
import { randomUUID } from 'node:crypto'
import { assertProviderBudget, reportProviderUsage } from '../provider-turn.ts'
import type { GigaChatConfig } from '../config.ts'
import { ChatError, type ProviderMessage } from '../types.ts'

const oauthUrl = 'https://ngw.devices.sberbank.ru:9443/api/v2/oauth'
const apiUrl = 'https://api.giga.chat/v1'
type Stage = 'OAuth' | 'Список моделей' | 'Генерация'

export class GigaChatError extends ChatError {
  constructor(
    stage: Stage,
    detail: string,
    code:
      | 'timeout'
      | 'rate_limited'
      | 'provider_unavailable' = 'provider_unavailable',
  ) {
    super(code)
    this.message = stage + ' — ' + detail
  }
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function connectionError(stage: Stage, error: unknown) {
  const failure = record(error)
  const code = record(failure.cause).code
  if (failure.name === 'TimeoutError' || code === 'UND_ERR_CONNECT_TIMEOUT') {
    return new GigaChatError(
      stage,
      'истекло время ожидания запроса.',
      'timeout',
    )
  }
  if (
    typeof code === 'string' &&
    /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER/i.test(code)
  ) {
    return new GigaChatError(
      stage,
      'не удалось проверить сертификат TLS. Проверь доверенную цепочку Минцифры.',
    )
  }
  if (
    typeof code === 'string' &&
    [
      'ENOTFOUND',
      'EAI_AGAIN',
      'ECONNRESET',
      'ECONNREFUSED',
      'ENETUNREACH',
      'EHOSTUNREACH',
      'UND_ERR_SOCKET',
    ].includes(code)
  ) {
    return new GigaChatError(stage, 'сетевая ошибка ' + code + '.')
  }
  return new GigaChatError(stage, 'сбой соединения при обращении к GigaChat.')
}

export function readProviderFunction(
  response: unknown,
  definitions: readonly { name: string }[],
  forced?: string,
) {
  const { choices } = record(response)
  const choice = Array.isArray(choices) ? record(choices[0]) : {}
  if (choice.finish_reason !== 'function_call') return undefined
  const { name, arguments: raw } = record(record(choice.message).function_call)
  if (
    typeof name !== 'string' ||
    (forced && name !== forced) ||
    !definitions.some((item) => item.name === name)
  )
    return undefined
  let args: unknown = raw
  if (typeof raw === 'string') {
    if (raw.length > 16_384) return undefined
    try {
      args = JSON.parse(raw)
    } catch {
      return undefined
    }
  }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return undefined
  return { name, args }
}

export function createGigaChatClient(config: GigaChatConfig) {
  let token: { value: string; expiresAt: number } | undefined
  let pendingToken: Promise<string> | undefined

  async function request(
    stage: Stage,
    url: string,
    init: RequestInit,
    signal?: AbortSignal,
    streaming = false,
  ): Promise<unknown> {
    if (stage === 'Генерация' && config.maxRequestBytes !== undefined)
      assertProviderBudget(
        typeof init.body === 'string' ? init.body : undefined,
        config.maxRequestBytes,
      )
    const timeout = AbortSignal.timeout(streaming ? 90_000 : config.timeoutMs)
    try {
      const response = await fetch(url, {
        ...init,
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
      if (!response.ok) {
        const detail =
          response.status === 401 || response.status === 403
            ? 'проверь ключ, scope и доступ к модели.'
            : response.status === 429
              ? 'достигнут лимит запросов или квота.'
              : 'сервис отклонил запрос.'
        throw new GigaChatError(
          stage,
          'HTTP ' + response.status + ', ' + detail,
          response.status === 429 ? 'rate_limited' : 'provider_unavailable',
        )
      }
      return streaming ? response : await response.json()
    } catch (error) {
      if (error instanceof GigaChatError) throw error
      if (error instanceof SyntaxError)
        throw new GigaChatError(stage, 'сервис вернул некорректный JSON.')
      throw connectionError(stage, error)
    }
  }

  async function requestToken(signal?: AbortSignal) {
    const response = record(
      await request(
        'OAuth',
        oauthUrl,
        {
          method: 'POST',
          headers: {
            Authorization: 'Basic ' + config.authorizationKey,
            RqUID: randomUUID(),
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: new URLSearchParams({ scope: 'GIGACHAT_API_PERS' }),
        },
        signal,
      ),
    )
    const { access_token: accessToken, expires_at: expiresAt } = response
    if (
      typeof accessToken !== 'string' ||
      !accessToken.trim() ||
      typeof expiresAt !== 'number' ||
      !Number.isFinite(expiresAt)
    ) {
      throw new GigaChatError(
        'OAuth',
        'в ответе отсутствует токен или срок его действия.',
      )
    }
    const expiresAtMs = expiresAt < 1e12 ? expiresAt * 1000 : expiresAt
    if (expiresAtMs <= Date.now())
      throw new GigaChatError('OAuth', 'получен просроченный токен.')
    token = { value: accessToken, expiresAt: expiresAtMs }
    return accessToken
  }

  function getToken(signal?: AbortSignal) {
    if (token && token.expiresAt - Date.now() > 30_000)
      return Promise.resolve(token.value)
    pendingToken ??= requestToken(signal).finally(() => {
      pendingToken = undefined
    })
    return pendingToken
  }

  async function authHeaders(signal?: AbortSignal) {
    return {
      Authorization: 'Bearer ' + (await getToken(signal)),
      Accept: 'application/json',
    }
  }

  async function selectFunction(
    model: string,
    definitions: { name: string; description: string; parameters: object }[],
    prompt: string,
    signal: AbortSignal,
    forced?: string,
  ) {
    const response = record(
      await request(
        'Генерация',
        apiUrl + '/chat/completions',
        {
          method: 'POST',
          headers: {
            ...(await authHeaders(signal)),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            stream: false,
            max_tokens: 256,
            messages: [
              {
                role: 'user',
                content: prompt,
              },
            ],
            functions: definitions,
            function_call: forced ? { name: forced } : 'auto',
          }),
        },
        signal,
      ),
    )
    reportProviderUsage(response.usage)
    return readProviderFunction(response, definitions, forced)
  }

  return {
    async authenticate() {
      await getToken()
    },

    async listModels() {
      const result = record(
        await request('Список моделей', apiUrl + '/models', {
          headers: await authHeaders(),
        }),
      )
      if (!Array.isArray(result.data))
        throw new GigaChatError(
          'Список моделей',
          'в ответе отсутствует список.',
        )
      return result.data.map((item) => {
        const { id } = record(item)
        if (typeof id !== 'string' || !id.trim())
          throw new GigaChatError(
            'Список моделей',
            'некорректный идентификатор модели.',
          )
        return id
      })
    },

    async countTokens(
      model: string,
      texts: readonly string[],
      signal: AbortSignal,
    ) {
      const result = await request(
        'Генерация',
        apiUrl + '/tokens/count',
        {
          method: 'POST',
          headers: {
            ...(await authHeaders(signal)),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ model, input: texts }),
        },
        signal,
      )
      if (!Array.isArray(result) || result.length !== texts.length)
        throw new ChatError('provider_unavailable')
      return result.map((entry: unknown) => {
        const { tokens } = record(entry)
        if (
          typeof tokens !== 'number' ||
          !Number.isSafeInteger(tokens) ||
          tokens < 0
        )
          throw new ChatError('provider_unavailable')
        return tokens
      })
    },

    async *streamText(
      model: string,
      messages: readonly ProviderMessage[],
      maxTokens: number,
      signal: AbortSignal,
    ) {
      const response = await request(
        'Генерация',
        apiUrl + '/chat/completions',
        {
          method: 'POST',
          headers: {
            ...(await authHeaders(signal)),
            Accept: 'text/event-stream',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages,
            max_tokens: maxTokens,
            stream: true,
          }),
        },
        signal,
        true,
      )
      if (
        !(response instanceof Response) ||
        !response.body ||
        !response.headers.get('content-type')?.includes('text/event-stream')
      ) {
        throw new ChatError('provider_unavailable')
      }
      let failed = false
      for await (const data of readEventData(response.body)) {
        if (data === '[DONE]') {
          if (failed) throw new ChatError('provider_unavailable')
          return
        }
        const frame = record(JSON.parse(data))
        reportProviderUsage(frame.usage)
        if (frame.error) throw new ChatError('provider_unavailable')
        const choice = Array.isArray(frame.choices)
          ? record(frame.choices[0])
          : {}
        if (
          choice.finish_reason === 'error' ||
          choice.finish_reason === 'function_call'
        )
          failed = true
        const { content } = record(choice.delta)
        if (typeof content === 'string' && content) yield content
      }
      signal.throwIfAborted()
      throw new ChatError('provider_unavailable')
    },

    selectFunction,

    selectScheduleFunction(
      model: string,
      definition: { name: string; description: string; parameters: object },
      args: object,
      signal: AbortSignal,
    ) {
      return selectFunction(
        model,
        [definition],
        'Вызови предложенную функцию с аргументами из JSON: ' +
          JSON.stringify(args),
        signal,
        definition.name,
      )
    },

    async generateText(
      model: string,
      prompt: string | readonly ProviderMessage[],
      maxTokens: number,
      signal?: AbortSignal,
    ) {
      const result = record(
        await request(
          'Генерация',
          apiUrl + '/chat/completions',
          {
            method: 'POST',
            headers: {
              ...(await authHeaders(signal)),
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              model,
              messages:
                typeof prompt === 'string'
                  ? [{ role: 'user', content: prompt }]
                  : prompt,
              max_tokens: maxTokens,
              stream: false,
            }),
          },
          signal,
        ),
      )
      const choice = Array.isArray(result.choices)
        ? record(result.choices[0])
        : {}
      const { content } = record(choice.message)
      const { prompt_tokens, completion_tokens, total_tokens } = record(
        result.usage,
      )
      if (typeof content !== 'string' || !content.trim())
        throw new GigaChatError('Генерация', 'ответ модели не содержит текста.')
      if (
        typeof result.model !== 'string' ||
        typeof prompt_tokens !== 'number' ||
        typeof completion_tokens !== 'number' ||
        typeof total_tokens !== 'number'
      ) {
        throw new GigaChatError(
          'Генерация',
          'сервис не вернул модель или статистику токенов.',
        )
      }
      return {
        model: result.model,
        text: content,
        usage: { prompt_tokens, completion_tokens, total_tokens },
      }
    },
  }
}

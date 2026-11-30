import { beginProviderUse } from './provider-turn.ts'
import type { ProviderMessage } from './types.ts'

const modelIds = {
  lite: 'GigaChat-2',
  pro: 'GigaChat-2-Pro',
  max: 'GigaChat-2-Max',
  ultra: 'GigaChat-3-Ultra',
} as const

type Tier = keyof typeof modelIds
type Intent = 'chat' | 'tools'

interface Route {
  id: string
  dailyTokens: number
}

export type ModelRouting = Record<Intent, Route>

function isTier(value: string): value is Tier {
  return Object.hasOwn(modelIds, value)
}

export function readModelRouting(
  env: NodeJS.ProcessEnv,
  globalTokens: number,
): ModelRouting {
  const enabled = (env.ASSISTANT_ENABLED_MODEL_TIERS ?? 'pro')
    .split(',')
    .map((tier) => tier.trim())
  if (enabled.some((tier) => tier !== 'pro' && tier !== 'lite'))
    throw new Error('Для маршрутизации пока доступны только Pro и Lite.')
  const legacy = env.LLM_MODEL?.trim()
  if (legacy && legacy !== 'GigaChat-2-Pro' && legacy !== 'GigaChat-Pro')
    throw new Error(
      'LLM_MODEL поддерживает только Pro. Для Lite используй настройки маршрутизации.',
    )

  function route(name: 'CHAT' | 'TOOL'): Route {
    const tier = env['ASSISTANT_' + name + '_MODEL_TIER']?.trim() || 'pro'
    if (!isTier(tier) || !enabled.includes(tier))
      throw new Error('Маршрут использует недоступную модель: ' + name)
    const dailyTokens = Number(
      env['ASSISTANT_MODEL_' + tier.toUpperCase() + '_DAILY_TOKENS'] ??
        globalTokens,
    )
    if (
      !Number.isSafeInteger(dailyTokens) ||
      dailyTokens < 1 ||
      dailyTokens > globalTokens
    )
      throw new Error('Некорректный дневной лимит модели: ' + tier)
    return { id: modelIds[tier], dailyTokens }
  }
  return { chat: route('CHAT'), tools: route('TOOL') }
}

type Definition = { name: string; description: string; parameters: object }

export interface AssistantModelProvider {
  streamText(
    model: string,
    messages: readonly ProviderMessage[],
    maxTokens: number,
    signal: AbortSignal,
  ): AsyncIterable<string>
  selectFunction(
    model: string,
    definitions: Definition[],
    prompt: string,
    signal: AbortSignal,
  ): Promise<{ name: unknown; args: unknown } | undefined>
  selectScheduleFunction(
    model: string,
    definition: Definition,
    args: object,
    signal: AbortSignal,
  ): Promise<{ name: unknown; args: unknown } | undefined>
}

export function routeProvider(
  id: string,
  provider: AssistantModelProvider,
  routing: ModelRouting,
): AssistantModelProvider {
  async function select(intent: Intent, signal: AbortSignal) {
    signal.throwIfAborted()
    const model = routing[intent]
    await beginProviderUse(id, model.id, model.dailyTokens)
    signal.throwIfAborted()
    return model.id
  }

  return {
    async *streamText(_model, messages, maxTokens, signal) {
      yield* provider.streamText(
        await select('chat', signal),
        messages,
        maxTokens,
        signal,
      )
    },
    async selectFunction(_model, definitions, prompt, signal) {
      return provider.selectFunction(
        await select('tools', signal),
        definitions,
        prompt,
        signal,
      )
    },
    async selectScheduleFunction(_model, definition, args, signal) {
      return provider.selectScheduleFunction(
        await select('tools', signal),
        definition,
        args,
        signal,
      )
    },
  }
}

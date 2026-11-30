import { AsyncLocalStorage } from 'node:async_hooks'
import { ChatError } from './types.ts'

export interface ProviderAccounting {
  begin(provider: string, model: string, dailyTokens: number): Promise<void>
  actualTokens?: number
}

const providerTurn = new AsyncLocalStorage<{
  used: boolean
  selected: boolean
  accounting?: ProviderAccounting
}>()

export function withProviderTurn<T>(
  operation: () => T,
  accounting?: ProviderAccounting,
): T {
  return providerTurn.run(
    { used: false, selected: false, accounting },
    operation,
  )
}

export async function beginProviderUse(
  provider: string,
  model: string,
  dailyTokens: number,
) {
  const turn = providerTurn.getStore()
  if (!turn?.accounting || turn.selected)
    throw new ChatError('provider_unavailable')
  turn.selected = true
  await turn.accounting.begin(provider, model, dailyTokens)
}

export function reportProviderUsage(usage: unknown) {
  const accounting = providerTurn.getStore()?.accounting
  if (
    !accounting ||
    !usage ||
    typeof usage !== 'object' ||
    !('total_tokens' in usage)
  )
    return
  const tokens = usage.total_tokens
  if (
    typeof tokens === 'number' &&
    Number.isSafeInteger(tokens) &&
    tokens > 0 &&
    tokens <= 3_100_000
  )
    accounting.actualTokens = Math.max(accounting.actualTokens ?? 0, tokens)
}

export function assertProviderBudget(
  body: string | undefined,
  maxBytes: number,
) {
  const turn = providerTurn.getStore()
  if (turn?.used) throw new ChatError('provider_unavailable')
  if (!body || Buffer.byteLength(body, 'utf8') > maxBytes)
    throw new ChatError('context_limit')
  if (turn) turn.used = true
}

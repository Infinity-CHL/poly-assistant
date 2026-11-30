import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  readModelRouting,
  routeProvider,
  type AssistantModelProvider,
} from '../../server/ai/model-routing.ts'
import {
  reportProviderUsage,
  withProviderTurn,
} from '../../server/ai/provider-turn.ts'
import { ChatError } from '../../server/ai/types.ts'

test('routing defaults to Pro and paid routes fail closed', () => {
  assert.deepEqual(readModelRouting({}, 150_000), {
    chat: { id: 'GigaChat-2-Pro', dailyTokens: 150_000 },
    tools: { id: 'GigaChat-2-Pro', dailyTokens: 150_000 },
  })
  assert.equal(
    readModelRouting({ LLM_MODEL: 'GigaChat-Pro' }, 150_000).chat.id,
    'GigaChat-2-Pro',
  )
  for (const tier of ['max', 'ultra']) {
    assert.throws(() =>
      readModelRouting(
        { ASSISTANT_ENABLED_MODEL_TIERS: 'pro,' + tier },
        150_000,
      ),
    )
    assert.throws(() =>
      readModelRouting({ ASSISTANT_TOOL_MODEL_TIER: tier }, 150_000),
    )
  }
  assert.throws(() =>
    readModelRouting({ LLM_MODEL: 'GigaChat-2-Max' }, 150_000),
  )
  assert.throws(() =>
    readModelRouting({ ASSISTANT_CHAT_MODEL_TIER: 'lite' }, 150_000),
  )
  assert.throws(() =>
    readModelRouting({ ASSISTANT_MODEL_PRO_DAILY_TOKENS: '150001' }, 150_000),
  )
})

test('the provider-neutral route selects Lite for text and Pro for tools when explicitly configured', async () => {
  const routes = readModelRouting(
    {
      ASSISTANT_ENABLED_MODEL_TIERS: 'lite,pro',
      ASSISTANT_CHAT_MODEL_TIER: 'lite',
      ASSISTANT_MODEL_LITE_DAILY_TOKENS: '70000',
    },
    150_000,
  )
  const hits: string[] = []
  const charges: unknown[] = []
  const mock: AssistantModelProvider = {
    async *streamText(model) {
      hits.push(model)
      yield 'Ответ'
      reportProviderUsage({ total_tokens: 61 })
    },
    async selectFunction(model) {
      hits.push(model)
      reportProviderUsage({ total_tokens: 19 })
      return { name: 'create_task', args: {} }
    },
    async selectScheduleFunction(model) {
      hits.push(model)
      return { name: 'get_schedule', args: {} }
    },
  }
  const provider = routeProvider('mock', mock, routes)
  const signal = new AbortController().signal
  const definition = { name: 'get_schedule', description: '', parameters: {} }
  const accounting = {
    async begin(...args: unknown[]) {
      charges.push(args)
    },
    actualTokens: undefined as number | undefined,
  }

  await withProviderTurn(async () => {
    assert.deepEqual(
      await Array.fromAsync(provider.streamText('untrusted', [], 100, signal)),
      ['Ответ'],
    )
    await assert.rejects(provider.selectFunction('ignored', [], '', signal), {
      code: 'provider_unavailable',
    })
  }, accounting)
  assert.equal(accounting.actualTokens, 61)
  await withProviderTurn(async () => {
    assert.equal(
      (await provider.selectFunction('ignored', [], '', signal))?.name,
      'create_task',
    )
  }, accounting)
  await withProviderTurn(async () => {
    assert.equal(
      (await provider.selectScheduleFunction('ignored', definition, {}, signal))
        ?.name,
      'get_schedule',
    )
  }, accounting)
  assert.deepEqual(hits, ['GigaChat-2', 'GigaChat-2-Pro', 'GigaChat-2-Pro'])
  assert.deepEqual(charges, [
    ['mock', 'GigaChat-2', 70_000],
    ['mock', 'GigaChat-2-Pro', 150_000],
    ['mock', 'GigaChat-2-Pro', 150_000],
  ])

  await assert.rejects(
    withProviderTurn(
      () => Array.fromAsync(provider.streamText('ignored', [], 100, signal)),
      {
        async begin() {
          throw new ChatError('model_quota_exceeded')
        },
      },
    ),
    { code: 'model_quota_exceeded' },
  )
  assert.equal(hits.length, 3)
})

import { boundContext } from './context.ts'
import { buildSystemPrompt } from './system-prompt.ts'
import type { ChatMessage, ProviderMessage } from './types.ts'

interface StreamingProvider {
  streamText(
    model: string,
    messages: readonly ProviderMessage[],
    maxTokens: number,
    signal: AbortSignal,
  ): AsyncIterable<string>
}

export function createEngine(
  provider: StreamingProvider,
  model: string,
  inputTokens: number,
  outputTokens: number,
) {
  return async function* (
    history: readonly ChatMessage[],
    signal: AbortSignal,
    language?: 'ru' | 'en',
  ) {
    // Use a conservative UTF-8 budget locally to avoid a second GigaChat API call.
    const messages = await boundContext(
      buildSystemPrompt(new Date(), language),
      history.slice(-8),
      inputTokens,
      async (texts) => texts.map((text) => Buffer.byteLength(text, 'utf8')),
    )
    yield* provider.streamText(model, messages, outputTokens, signal)
  }
}

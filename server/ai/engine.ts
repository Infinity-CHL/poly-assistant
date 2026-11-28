import { boundContext } from './context.ts'
import { buildSystemPrompt } from './system-prompt.ts'
import type { ChatMessage, ProviderMessage } from './types.ts'

interface StreamingProvider {
  countTokens(
    model: string,
    texts: readonly string[],
    signal: AbortSignal,
  ): Promise<readonly number[]>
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
    evidence?: string,
  ) {
    const last = history.at(-1)
    const grounded =
      evidence && last?.role === 'user'
        ? [
            ...history.slice(0, -1),
            {
              ...last,
              content:
                last.content +
                '\n\nСправочные данные из проверенной базы знаний (JSON):\n' +
                evidence,
            },
          ]
        : history
    const messages = await boundContext(
      buildSystemPrompt(new Date()),
      grounded,
      inputTokens,
      (texts) => provider.countTokens(model, texts, signal),
    )
    yield* provider.streamText(model, messages, outputTokens, signal)
  }
}

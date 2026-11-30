import { ChatError } from './types.ts'

interface Request {
  owner: string
  attempt: string
  cancel: AbortController
}

interface Waiting extends Request {
  admit(): void
}

export function createAssistantQueue(capacity: number, waitMs: number) {
  let active: Request | undefined
  const waiting: Waiting[] = []

  function release(request: Request) {
    if (active !== request) return
    active = undefined
    waiting[0]?.admit()
  }

  return {
    async acquire(request: Request, signal: AbortSignal, onQueued: () => void) {
      signal.throwIfAborted()
      if (
        active?.owner === request.owner ||
        waiting.some((entry) => entry.owner === request.owner)
      )
        throw new ChatError('rate_limited')
      if (!active) {
        active = request
        return () => release(request)
      }
      if (waiting.length >= capacity) throw new ChatError('queue_full')

      return new Promise<() => void>((resolve, reject) => {
        function remove() {
          clearTimeout(timer)
          signal.removeEventListener('abort', abort)
          const index = waiting.indexOf(entry)
          if (index >= 0) waiting.splice(index, 1)
        }
        function abort() {
          remove()
          reject(signal.reason)
        }
        const entry = {
          ...request,
          admit() {
            remove()
            active = request
            resolve(() => release(request))
          },
        }
        const timer = setTimeout(() => {
          remove()
          reject(new ChatError('queue_timeout'))
        }, waitMs)
        waiting.push(entry)
        signal.addEventListener('abort', abort, { once: true })
        onQueued()
      })
    },
    cancel(owner: string, attempt: string) {
      const entry = [active, ...waiting].find(
        (item) => item?.owner === owner && item.attempt === attempt,
      )
      entry?.cancel.abort()
    },
    shutdown() {
      for (const entry of [...waiting]) entry.cancel.abort()
      active?.cancel.abort()
    },
  }
}

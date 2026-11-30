function delay(signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    function finish() {
      clearTimeout(timer)
      signal.removeEventListener('abort', finish)
      resolve()
    }
    const timer = setTimeout(finish, 2_500)
    signal.addEventListener('abort', finish, { once: true })
    if (signal.aborted) finish()
  })
}

export async function waitForAssistantHost(
  origin: string,
  signal: AbortSignal,
) {
  const warming = AbortSignal.any([signal, AbortSignal.timeout(75_000)])
  while (!warming.aborted) {
    try {
      const response = await fetch(origin + '/healthz', {
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.any([warming, AbortSignal.timeout(8_000)]),
      })
      if (
        response.ok &&
        response.headers.get('content-type')?.includes('application/json')
      ) {
        const health: unknown = await response.json()
        if (
          health &&
          typeof health === 'object' &&
          'status' in health &&
          health.status === 'ok'
        )
          return true
      } else {
        await response.body?.cancel()
      }
    } catch {
      // A free instance might not be listening yet. Only retry this anonymous read.
    }
    await delay(warming)
  }
  signal.throwIfAborted()
  return false
}

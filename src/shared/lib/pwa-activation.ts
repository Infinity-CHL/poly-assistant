export async function untilAborted<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted()
  let abort: (() => void) | undefined
  try {
    return await Promise.race([operation, new Promise<never>((_, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
    })])
  } finally {
    if (abort) signal.removeEventListener('abort', abort)
  }
}

/** Wait for installation and activation in one user action. No unbounded waits. */
export async function activateWaitingWorker(
  container: ServiceWorkerContainer,
  registration: ServiceWorkerRegistration,
  signal: AbortSignal,
  alreadyActivated = false,
  canActivate = () => true,
) {
  const previous = container.controller
  if (
    !previous ||
    (alreadyActivated && !registration.waiting && !registration.installing)
  )
    return
  const pause = () =>
    new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason)
        return
      }
      const abort = () => {
        clearTimeout(timer)
        reject(signal.reason)
      }
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort)
        resolve()
      }, 100)
      signal.addEventListener('abort', abort, { once: true })
    })
  // update() itself can hang; the outer deadline must also stop that wait.
  if (!registration.waiting && !registration.installing)
    await untilAborted(registration.update(), signal)
  let promoted: ServiceWorker | null = null
  while (!signal.aborted) {
    if (container.controller && container.controller !== previous) return
    const worker = registration.waiting
    if (worker && worker !== promoted && worker.state === 'installed') {
      if (!canActivate()) throw new Error('Update deferred')
      promoted = worker
      worker.postMessage({ type: 'SKIP_WAITING' })
    }
    await pause()
  }
  throw signal.reason
}

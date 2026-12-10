import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activateWaitingWorker } from '../../src/shared/lib/pwa-activation.ts'

test('one click waits for a new worker to install and activates it once', async () => {
  const previous = {} as ServiceWorker
  const container = { controller: previous } as ServiceWorkerContainer
  let posts = 0
  const candidate = {
    state: 'installed',
    postMessage(message: unknown) {
      assert.deepEqual(message, { type: 'SKIP_WAITING' })
      posts++
      Object.assign(container, { controller: candidate })
    },
  } as unknown as ServiceWorker
  const registration = {
    waiting: null as ServiceWorker | null,
    installing: null,
    async update() {
      setTimeout(() => {
        this.waiting = candidate
      }, 20)
    },
  }
  await activateWaitingWorker(
    container,
    registration as unknown as ServiceWorkerRegistration,
    AbortSignal.timeout(1000),
  )
  assert.equal(posts, 1)
})
test('unresponsive update fails within the deadline', async () => {
  const container = { controller: {} } as ServiceWorkerContainer
  const registration = {
    waiting: null,
    installing: null,
    update: () => new Promise(() => {}),
  } as unknown as ServiceWorkerRegistration
  // Keep the node test runner alive until the abort fires.
  const keepAlive = setTimeout(() => {}, 200)
  try {
    await assert.rejects(
      activateWaitingWorker(container, registration, AbortSignal.timeout(30)),
      { name: 'TimeoutError' },
    )
  } finally {
    clearTimeout(keepAlive)
  }
})

test('a draft created while the worker installs prevents promotion', async () => {
  const container = { controller: {} } as ServiceWorkerContainer
  let promoted = false
  const registration = {
    waiting: { state: 'installed', postMessage() { promoted = true } },
  } as unknown as ServiceWorkerRegistration
  await assert.rejects(activateWaitingWorker(container, registration, AbortSignal.timeout(1000), false, () => false), /deferred/)
  assert.equal(promoted, false)
})

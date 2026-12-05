import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import {
  readPushKey,
  readPushTopics,
} from '../../src/shared/lib/browser-push.ts'

test('browser Push settings validate the VAPID key and known topics', () => {
  const valid = Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString(
    'base64url',
  )
  assert.equal(readPushKey(valid)?.length, 65)
  assert.equal(readPushKey('a'.repeat(87)), null)
  assert.equal(readPushKey('not a key'), null)
  assert.deepEqual(readPushTopics(['updates', 'unknown', 'updates', 'tasks']), [
    'tasks',
    'updates',
  ])
})

test('service worker notifications use only a generic message and a fixed destination', async () => {
  const listeners = new Map<string, (event: unknown) => void>()
  const notifications: { title: string; tag: string; body: string }[] = []
  const routes: string[] = []
  const code = await readFile(
    new URL('../../public/poly-push.js', import.meta.url),
    'utf8',
  )
  runInNewContext(code, {
    self: {
      addEventListener: (key: string, callback: (event: unknown) => void) =>
        listeners.set(key, callback),
      registration: {
        showNotification: async (
          title: string,
          data: { tag: string; body: string },
        ) => notifications.push({ title, tag: data.tag, body: data.body }),
      },
      clients: {
        openWindow: async (location: string) => routes.push(location),
      },
    },
  })
  const push = listeners.get('push')
  assert(push)
  push({
    data: { json: () => ({ topic: 'unknown' }) },
    waitUntil: () => assert.fail('Unexpected notification'),
  })
  let task: Promise<unknown> | undefined
  push({
    data: {
      json: () => ({ topic: 'tasks', body: 'Private task', url: '/private' }),
    },
    waitUntil: (input: Promise<unknown>) => {
      task = input
    },
  })
  await task
  assert.deepEqual(notifications, [
    {
      title: 'Поли',
      tag: 'poly-tasks',
      body: 'Новое уведомление в приложении.',
    },
  ])
  const click = listeners.get('notificationclick')
  assert(click)
  click({
    notification: { tag: 'poly-tasks', close() {} },
    waitUntil: (input: Promise<unknown>) => {
      task = input
    },
  })
  await task
  assert.deepEqual(routes, ['/notifications'])
})

import { test, expect } from './fixtures'

test('Web Push asks only after opt-in and saves and removes the current device', async ({
  qa,
  page,
}) => {
  await qa.useSession()
  await page.addInitScript(() => {
    let prompts = 0
    let permission = 'default'
    let subscribed = false
    const device = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/fixture-device',
      toJSON: () => ({
        keys: { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) },
      }),
      unsubscribe: async () => {
        subscribed = false
        return true
      },
    }
    const registration = {
      active: {},
      pushManager: {
        getSubscription: async () => (subscribed ? device : null),
        subscribe: async () => {
          subscribed = true
          return device
        },
      },
    }
    Object.defineProperty(globalThis, 'PushManager', {
      configurable: true,
      value: function PushManager() {},
    })
    Object.defineProperty(globalThis, 'Notification', {
      configurable: true,
      value: {
        get permission() {
          return permission
        },
        requestPermission: async () => {
          prompts++
          permission = 'granted'
          return permission
        },
      },
    })
    Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
      configurable: true,
      value: async () => registration,
    })
    Object.defineProperty(document, 'pushPrompts', { get: () => prompts })
  })
  let topics: string[] = []
  await page.route('**/rest/v1/rpc/*push*', (route) => {
    const endpoint = new URL(route.request().url()).pathname.split('/').at(-1)
    if (endpoint === 'get_push_topics') return route.fulfill({ json: topics })
    if (endpoint === 'save_push_device')
      topics = route.request().postDataJSON().p_topics
    if (endpoint === 'remove_push_device') topics = []
    return route.fulfill({ status: 204 })
  })
  await page.goto('/settings#notifications')
  const toggle = page.getByRole('switch', { name: 'Разрешить Web Push' })
  await expect(toggle).not.toBeChecked()
  const prompts = () =>
    page.evaluate(() => Reflect.get(document, 'pushPrompts'))
  expect(await prompts()).toBe(0)
  await toggle.click()
  await expect(toggle).toBeChecked()
  expect(await prompts()).toBe(1)
  await page.getByRole('switch', { name: 'Дедлайны задач' }).click()
  await expect(
    page.getByRole('switch', { name: 'Дедлайны задач' }),
  ).not.toBeChecked()
  expect(topics).not.toContain('tasks')
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  expect(topics).toEqual([])
})

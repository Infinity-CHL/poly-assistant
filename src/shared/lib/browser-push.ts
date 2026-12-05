export const pushTopics = [
  'tasks',
  'schedule',
  'announcements',
  'updates',
] as const
export type PushTopic = (typeof pushTopics)[number]

export function readPushKey(value: unknown) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(value))
    return null
  const key = Uint8Array.from(
    atob(value.replaceAll('-', '+').replaceAll('_', '/') + '='),
    (char) => char.charCodeAt(0),
  )
  return key.length === 65 && key[0] === 4 ? key : null
}

export function readPushTopics(value: unknown): PushTopic[] {
  return Array.isArray(value)
    ? pushTopics.filter((topic) => value.includes(topic))
    : []
}

export function supportsBrowserPush() {
  return (
    globalThis.isSecureContext &&
    'Notification' in globalThis &&
    'PushManager' in globalThis &&
    'serviceWorker' in navigator
  )
}

export async function activePushSubscription() {
  if (!supportsBrowserPush()) return null
  const registration = await navigator.serviceWorker.getRegistration()
  return registration?.pushManager.getSubscription() ?? null
}

export async function stopBrowserPush() {
  const subscription = await activePushSubscription()
  if (subscription) await subscription.unsubscribe()
}

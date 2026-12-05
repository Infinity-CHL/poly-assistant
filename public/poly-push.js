self.addEventListener('push', (event) => {
  let topic
  try {
    topic = event.data?.json()?.topic
  } catch {
    return
  }
  if (!['tasks', 'schedule', 'announcements', 'updates'].includes(topic)) return
  event.waitUntil(
    self.registration.showNotification('Поли', {
      body: 'Новое уведомление в приложении.',
      icon: '/icons/icon-192.png',
      tag: 'poly-' + topic,
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  if (!event.notification.tag.startsWith('poly-')) return
  event.notification.close()
  event.waitUntil(self.clients.openWindow('/notifications'))
})

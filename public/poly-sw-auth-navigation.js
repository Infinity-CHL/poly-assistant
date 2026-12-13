// A worker that already supports online Auth navigation keeps the normal
// waiting-worker flow. Upgrade a legacy worker once, without reloading tabs.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'POLY_AUTH_NAVIGATION')
    event.ports[0]?.postMessage(true)
})

self.addEventListener('install', (event) => {
  const active = self.registration.active
  if (!active) return
  event.waitUntil(new Promise((resolve) => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => finish(false), 2_000)
    function finish(supported) {
      clearTimeout(timer)
      channel.port1.close()
      resolve(supported)
    }
    channel.port1.onmessage = () => finish(true)
    try {
      active.postMessage({ type: 'POLY_AUTH_NAVIGATION' }, [channel.port2])
    } catch {
      // If the previous worker stopped, let the normal lifecycle take over.
      finish(true)
    }
  }).then((supported) => {
    if (!supported) return self.skipWaiting()
  }))
})

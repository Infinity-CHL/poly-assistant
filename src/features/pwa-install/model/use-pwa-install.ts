import { useSyncExternalStore } from 'react'
import { createPwaInstall } from './install-state'

let store: ReturnType<typeof createPwaInstall> | undefined

export function initPwaInstall() {
  store ??= createPwaInstall({
    events: window,
    displayMode: window.matchMedia('(display-mode: standalone)'),
    appleStandalone: () =>
      'standalone' in navigator && navigator.standalone === true,
    storage: {
      getItem: (key) => window.localStorage.getItem(key),
      setItem: (key, value) => window.localStorage.setItem(key, value),
    },
  })
  return store
}

export function usePwaInstall() {
  const install = initPwaInstall()
  const state = useSyncExternalStore(install.subscribe, install.getSnapshot)
  return {
    state,
    dismiss: install.dismiss,
    requestInstall: install.requestInstall,
  }
}

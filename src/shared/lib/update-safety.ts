import { useLayoutEffect, useSyncExternalStore } from 'react'

const blockers = new Set<symbol>()
const listeners = new Set<() => void>()

export const updateBlocked = () => blockers.size > 0

export function useBlockAppUpdate(blocked: boolean) {
  useLayoutEffect(() => {
    if (!blocked) return
    const id = Symbol()
    blockers.add(id)
    listeners.forEach((notify) => notify())
    return () => {
      blockers.delete(id)
      listeners.forEach((notify) => notify())
    }
  }, [blocked])
}

function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}

export function useAppUpdateBlocked() {
  return useSyncExternalStore(subscribe, updateBlocked)
}

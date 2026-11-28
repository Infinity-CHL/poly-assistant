import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import {
  darkMedia,
  parseTheme,
  resolveTheme,
  themeColors,
  themeStorageKey,
  type ThemeMode,
} from './preferences'
import { themeContext } from './theme-context'

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, updateMode] = useState(() => {
    try {
      return parseTheme(localStorage.getItem(themeStorageKey))
    } catch {
      return 'system'
    }
  })
  const [media] = useState(() => window.matchMedia(darkMedia))
  const [prefersDark, setPrefersDark] = useState(media.matches)
  const resolved = resolveTheme(mode, prefersDark)

  useEffect(() => {
    function onChange(event: MediaQueryListEvent) {
      setPrefersDark(event.matches)
    }
    function onStorage(event: StorageEvent) {
      if (event.key === themeStorageKey || event.key === null)
        updateMode(parseTheme(event.newValue))
    }
    media.addEventListener('change', onChange)
    window.addEventListener('storage', onStorage)
    return () => {
      media.removeEventListener('change', onChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [media])

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = resolved
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', themeColors[resolved])
  }, [resolved])

  function setMode(value: ThemeMode) {
    updateMode(value)
    try {
      localStorage.setItem(themeStorageKey, value)
    } catch {
      // The selected theme still applies in this tab.
    }
  }

  return (
    <themeContext.Provider value={{ mode, resolved, setMode }}>
      {children}
    </themeContext.Provider>
  )
}

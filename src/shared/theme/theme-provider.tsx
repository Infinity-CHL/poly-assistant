import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import {
  darkMedia,
  reducedMotionMedia,
  parseTheme,
  readPreferences,
  parsePreferences,
  resolveTheme,
  themeColors,
  themeStorageKey,
  preferencesKey,
  type ThemeMode,
  type BrowserPreferences,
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
  const [preferences, updatePreferences] = useState(readPreferences)
  const [dark] = useState(() => window.matchMedia(darkMedia))
  const [reduced] = useState(() => window.matchMedia(reducedMotionMedia))
  const [prefersDark, setPrefersDark] = useState(dark.matches)
  const [prefersReduced, setPrefersReduced] = useState(reduced.matches)
  const resolved = resolveTheme(mode, prefersDark)
  const motionEnabled = preferences.motion && !prefersReduced

  useEffect(() => {
    const onDark = (event: MediaQueryListEvent) => setPrefersDark(event.matches)
    const onReduced = (event: MediaQueryListEvent) =>
      setPrefersReduced(event.matches)
    function onStorage(event: StorageEvent) {
      if (event.storageArea === window.sessionStorage) return
      if (event.key === themeStorageKey || event.key === null)
        updateMode(parseTheme(event.newValue))
      if (event.key === preferencesKey || event.key === null)
        updatePreferences(parsePreferences(event.newValue))
    }
    dark.addEventListener('change', onDark)
    reduced.addEventListener('change', onReduced)
    window.addEventListener('storage', onStorage)
    return () => {
      dark.removeEventListener('change', onDark)
      reduced.removeEventListener('change', onReduced)
      window.removeEventListener('storage', onStorage)
    }
  }, [dark, reduced])

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = resolved
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', themeColors[resolved])
  }, [resolved])

  useLayoutEffect(() => {
    document.documentElement.dataset.motion = motionEnabled ? 'on' : 'off'
  }, [motionEnabled])

  function persist(key: string, value: string) {
    try {
      localStorage.setItem(key, value)
    } catch {
      // Preferences still apply in this tab.
    }
  }

  function setMode(value: ThemeMode) {
    updateMode(value)
    persist(themeStorageKey, value)
  }

  function setPreference(key: keyof BrowserPreferences, value: boolean) {
    const next = { ...preferences, [key]: value }
    updatePreferences(next)
    persist(preferencesKey, JSON.stringify(next))
  }

  return (
    <themeContext.Provider
      value={{
        mode,
        resolved,
        setMode,
        preferences,
        motionEnabled,
        prefersReduced,
        setPreference,
      }}
    >
      {children}
    </themeContext.Provider>
  )
}

import { createContext, useContext } from 'react'
import type {
  BrowserPreferences,
  ResolvedTheme,
  ThemeMode,
} from './preferences'

export const themeContext = createContext<{
  mode: ThemeMode
  resolved: ResolvedTheme
  preferences: BrowserPreferences
  motionEnabled: boolean
  prefersReduced: boolean
  setPreference: (key: keyof BrowserPreferences, value: boolean) => void
  setMode: (mode: ThemeMode) => void
} | null>(null)

export function useTheme() {
  const value = useContext(themeContext)
  if (!value) throw new Error('ThemeProvider отсутствует')
  return value
}

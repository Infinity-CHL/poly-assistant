import { createContext, useContext } from 'react'
import type { ResolvedTheme, ThemeMode } from './preferences'

export const themeContext = createContext<{
  mode: ThemeMode
  resolved: ResolvedTheme
  setMode: (mode: ThemeMode) => void
} | null>(null)

export function useTheme() {
  const value = useContext(themeContext)
  if (!value) throw new Error('ThemeProvider отсутствует')
  return value
}

export const themeStorageKey = 'poly-assistant:theme'
export const preferencesKey = 'poly-assistant:preferences'
export const reducedMotionMedia = '(prefers-reduced-motion: reduce)'
export const darkMedia = '(prefers-color-scheme: dark)'
export const themeColors = { light: '#f7f6fb', dark: '#121119' } as const
export const themeModes = ['light', 'dark', 'system'] as const
export type ThemeMode = (typeof themeModes)[number]
export type ResolvedTheme = keyof typeof themeColors

export function parseTheme(value: unknown): ThemeMode {
  return themeModes.includes(value as ThemeMode)
    ? (value as ThemeMode)
    : 'system'
}

export function resolveTheme(
  mode: ThemeMode,
  prefersDark: boolean,
): ResolvedTheme {
  return mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode
}

const defaultPreferences = {
  motion: true,
  voice: true,
  notificationBadge: true,
}
export type BrowserPreferences = typeof defaultPreferences

export function parsePreferences(value: string | null): BrowserPreferences {
  try {
    const saved: Partial<BrowserPreferences> | null = JSON.parse(
      value ?? 'null',
    )
    return {
      motion: saved?.motion !== false,
      voice: saved?.voice !== false,
      notificationBadge: saved?.notificationBadge !== false,
    }
  } catch {
    return defaultPreferences
  }
}

export function readPreferences(): BrowserPreferences {
  try {
    return parsePreferences(localStorage.getItem(preferencesKey))
  } catch {
    return defaultPreferences
  }
}

// Vite injects this before stylesheets and the application module.
export function themeBootstrap() {
  return `(()=>{let saved;try{saved=localStorage.getItem(${JSON.stringify(themeStorageKey)})}catch{}const mode=${JSON.stringify(themeModes)}.includes(saved)?saved:'system';const theme=mode==='system'?(matchMedia(${JSON.stringify(darkMedia)}).matches?'dark':'light'):mode;let motion=true;try{motion=JSON.parse(localStorage.getItem(${JSON.stringify(preferencesKey)})||'null')?.motion!==false}catch{}document.documentElement.dataset.motion=motion&&!matchMedia(${JSON.stringify(reducedMotionMedia)}).matches?'on':'off';document.documentElement.dataset.theme=theme;document.querySelector('meta[name="theme-color"]').content=${JSON.stringify(themeColors)}[theme];})()`
}

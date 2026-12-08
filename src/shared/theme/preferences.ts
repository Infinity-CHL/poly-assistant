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

export const textScales = [100, 125, 150, 175, 200] as const
export const speechRates = [0.75, 1, 1.25, 1.5] as const
export const accessibilityDefaults = {
  motion: true,
  textScale: 100 as (typeof textScales)[number],
  highContrast: false,
  strongFocus: false,
  autoSpeak: false,
  speechRate: 1 as (typeof speechRates)[number],
  speechVoice: null as string | null,
}

const defaultPreferences = {
  ...accessibilityDefaults,
  voice: true,
  notificationBadge: true,
  winter: true,
}
export type BrowserPreferences = typeof defaultPreferences

export function parsePreferences(value: string | null): BrowserPreferences {
  try {
    const saved: Partial<BrowserPreferences> | null = JSON.parse(
      value ?? 'null',
    )
    return {
      ...accessibilityDefaults,
      motion: saved?.motion !== false,
      textScale:
        saved?.textScale && textScales.includes(saved.textScale)
          ? saved.textScale
          : accessibilityDefaults.textScale,
      highContrast: saved?.highContrast === true,
      strongFocus: saved?.strongFocus === true,
      autoSpeak: saved?.autoSpeak === true,
      speechRate:
        saved?.speechRate && speechRates.includes(saved.speechRate)
          ? saved.speechRate
          : accessibilityDefaults.speechRate,
      speechVoice:
        typeof saved?.speechVoice === 'string' &&
        saved.speechVoice.length <= 512 && saved.speechVoice.trim()
          ? saved.speechVoice
          : accessibilityDefaults.speechVoice,
      voice: saved?.voice !== false,
      notificationBadge: saved?.notificationBadge !== false,
      winter: saved?.winter !== false,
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
  return `(()=>{let saved;try{saved=localStorage.getItem(${JSON.stringify(themeStorageKey)})}catch{}const mode=${JSON.stringify(themeModes)}.includes(saved)?saved:'system';const theme=mode==='system'?(matchMedia(${JSON.stringify(darkMedia)}).matches?'dark':'light'):mode;let prefs;try{prefs=JSON.parse(localStorage.getItem(${JSON.stringify(preferencesKey)})||'null')}catch{}const data=document.documentElement.dataset;data.motion=prefs?.motion!==false&&!matchMedia(${JSON.stringify(reducedMotionMedia)}).matches?'on':'off';data.textScale=${JSON.stringify(textScales)}.includes(prefs?.textScale)?String(prefs.textScale):'100';data.contrast=prefs?.highContrast===true?'high':'standard';data.strongFocus=String(prefs?.strongFocus===true);data.theme=theme;document.querySelector('meta[name="theme-color"]').content=${JSON.stringify(themeColors)}[theme];})()`
}

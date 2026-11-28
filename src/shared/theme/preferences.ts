export const themeStorageKey = 'poly-assistant:theme'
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

// Vite injects this before stylesheets and the application module.
export function themeBootstrap() {
  return `(()=>{let saved;try{saved=localStorage.getItem(${JSON.stringify(themeStorageKey)})}catch{}const mode=${JSON.stringify(themeModes)}.includes(saved)?saved:'system';const theme=mode==='system'?(matchMedia(${JSON.stringify(darkMedia)}).matches?'dark':'light'):mode;document.documentElement.dataset.theme=theme;document.querySelector('meta[name="theme-color"]').content=${JSON.stringify(themeColors)}[theme];})()`
}

export const languages = ['ru', 'en'] as const
export type Language = (typeof languages)[number]
export const languageStorageKey = 'poly-assistant:language'
export const intlLocales = { ru: 'ru-RU', en: 'en-GB' } as const
export const speechLocales = { ru: 'ru-RU', en: 'en-US' } as const

export function isLanguage(value: unknown): value is Language {
  return value === 'ru' || value === 'en'
}

export function detectLanguage(
  saved: unknown,
  device: readonly string[],
): Language {
  if (isLanguage(saved)) return saved
  for (const locale of device) {
    const language = locale.toLowerCase().split('-')[0]
    if (isLanguage(language)) return language
  }
  return 'ru'
}

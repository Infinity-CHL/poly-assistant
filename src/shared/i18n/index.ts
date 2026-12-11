import { createInstance } from 'i18next'
import { initReactI18next, useTranslation } from 'react-i18next'
import { achievements } from './achievements'
import { auth } from './auth'
import { welcome } from './welcome'
import { releaseUi } from './release-ui'
import { common } from './common'
import { international } from './international'
import { smartDayUi } from './smart-day'
import {
  detectLanguage,
  intlLocales,
  isLanguage,
  languageStorageKey,
  type Language,
} from './language'

export {
  intlLocales,
  isLanguage,
  languages,
  speechLocales,
  type Language,
} from './language'

export const resources = {
  ru: {
    common: common.ru,
    releaseUi: releaseUi.ru,
    achievements: achievements.ru,
    auth: auth.ru,
    international: international.ru,
    welcome: welcome.ru,
    smartDay: smartDayUi.ru,
  },
  en: {
    common: common.en,
    releaseUi: releaseUi.en,
    achievements: achievements.en,
    auth: auth.en,
    international: international.en,
    welcome: welcome.en,
    smartDay: smartDayUi.en,
  },
} as const

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common'
    resources: (typeof resources)['ru']
    strictKeyChecks: true
  }
}

function storedLanguage() {
  try {
    return globalThis.localStorage?.getItem(languageStorageKey)
  } catch {
    return null
  }
}

let languageConfirmedInTab = false
export function hasLanguagePreference() {
  return languageConfirmedInTab || isLanguage(storedLanguage())
}

export async function confirmLanguage(language: Language) {
  await i18n.changeLanguage(language)
  languageConfirmedInTab = true
  try {
    globalThis.localStorage?.setItem(languageStorageKey, language)
  } catch {
    // Keep the explicit selection in memory if storage is blocked.
  }
}

export const i18n = createInstance()
const initialLanguage = detectLanguage(
  storedLanguage(),
  globalThis.navigator?.languages ?? [],
)
void i18n.use(initReactI18next).init({
  resources,
  lng: initialLanguage,
  fallbackLng: 'ru',
  supportedLngs: ['ru', 'en'],
  defaultNS: 'common',
  initAsync: false,
  interpolation: { escapeValue: false },
})
if (typeof document !== 'undefined')
  document.documentElement.lang = initialLanguage
i18n.on('languageChanged', (language) => {
  if (!isLanguage(language)) return
  if (typeof document !== 'undefined') document.documentElement.lang = language
  try {
    globalThis.localStorage?.setItem(languageStorageKey, language)
  } catch {
    // The preference still applies for the life of this tab.
  }
})

export function useLanguage() {
  const { i18n: instance } = useTranslation()
  const language: Language = instance.resolvedLanguage === 'en' ? 'en' : 'ru'
  return { language, locale: intlLocales[language] }
}

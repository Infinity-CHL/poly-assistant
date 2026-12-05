import { useTranslation } from 'react-i18next'
import { i18n, languages, useLanguage } from '@/shared/i18n'
import { Button } from './button'

const names = { ru: 'Русский', en: 'English' }

export function LanguagePicker() {
  const { t } = useTranslation()
  const { language } = useLanguage()
  return (
    <div
      role="group"
      aria-label={t('language')}
      className="flex flex-wrap gap-2"
    >
      {languages.map((option) => (
        <Button
          key={option}
          type="button"
          variant={language === option ? 'secondary' : 'ghost'}
          aria-pressed={language === option}
          lang={option}
          onClick={() => void i18n.changeLanguage(option)}
        >
          {names[option]}
        </Button>
      ))}
    </div>
  )
}

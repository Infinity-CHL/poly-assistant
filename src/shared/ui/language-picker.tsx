import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { confirmLanguage, languages, useLanguage } from '@/shared/i18n'
import { Button } from './button'
import { Icon } from './icon'

const names = { ru: 'Русский', en: 'English' }

export function LanguagePicker({
  dropdown = false,
  compact = false,
  short = false,
}: {
  dropdown?: boolean
  compact?: boolean
  short?: boolean
}) {
  if (dropdown) return <LanguageDropdown compact={compact} short={short} />
  return <LanguageButtons />
}

function LanguageButtons() {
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
          onClick={() => void confirmLanguage(option)}
        >
          {names[option]}
        </Button>
      ))}
    </div>
  )
}

function LanguageDropdown({ compact, short }: { compact: boolean; short: boolean }) {
  const { t } = useTranslation()
  const { language: resolvedLanguage } = useLanguage()
  const language = resolvedLanguage === 'en' ? 'en' : 'ru'
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [open])

  return (
    <div
      ref={root}
      className={compact ? 'static w-fit' : 'relative w-fit max-w-full'}
      onBlur={(event) => {
        if (
          event.relatedTarget instanceof Node &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault()
          event.stopPropagation()
          setOpen(false)
          trigger.current?.focus()
        }
      }}
    >
      <Button
        ref={trigger}
        type="button"
        variant={compact || short ? 'ghost' : 'outline'}
        data-compact-language={compact || undefined}
        className={compact || short ? 'min-w-11 min-h-11 gap-1 px-2 tabular-nums' : 'gap-2 px-3'}
        aria-label={compact || short ? undefined : t('language') + ': ' + names[language]}
        aria-description={compact || short ? t('language') + ': ' + names[language] : undefined}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={(event) => {
          event.currentTarget.focus({ preventScroll: true })
          setOpen((value) => !value)
        }}
      >
        {!compact && !short && <svg
          aria-hidden="true"
          focusable="false"
          className="size-5 shrink-0 text-accent-foreground"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        >
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18" />
        </svg>}
        <span lang={language}>
          {compact || short ? language.toUpperCase() : names[language]}
        </span>
        {!compact && !short && (
          <Icon
            name="down"
            className={
              'size-4 transition-transform ' + (open ? 'rotate-180' : '')
            }
          />
        )}
      </Button>
      {open && (
        <div
          id={id}
          role="group"
          aria-label={t('language')}
          className="absolute end-0 top-full z-30 mt-2 w-56 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface p-2 shadow-lg"
        >
          <p className="px-3 py-1 text-xs font-semibold text-muted-foreground">
            {t('language')}
          </p>
          {languages.map((option) => (
            <Button
              key={option}
              type="button"
              variant={language === option ? 'secondary' : 'ghost'}
              className="w-full justify-between rounded-lg px-3"
              aria-pressed={language === option}
              lang={option}
              onClick={() => {
                setOpen(false)
                void confirmLanguage(option)
                trigger.current?.focus()
              }}
            >
              <span>{names[option]}</span>
              {language === option && <Icon name="check" />}
            </Button>
          ))}
          <div className="mt-2 border-t border-border pt-2">
            <p className="px-3 py-1 text-xs font-semibold text-muted-foreground">
              {t('languagesComingSoon')}
            </p>
            {[
              ['zh', '中文'],
              ['ar', 'العربية'],
              ['hi', 'हिन्दी'],
              ['uz', 'O‘zbekcha'],
            ].map(([code, name]) => (
              <div
                key={code}
                className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm text-muted-foreground"
              >
                <span lang={code} dir="auto">
                  {name}
                </span>
                <span className="text-xs">{t('comingSoon')}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

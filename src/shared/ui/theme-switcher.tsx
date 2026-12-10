import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AdaptivePanel } from './adaptive-panel'
import { IconButton } from './button'
import { useTheme } from '../theme/theme-context'
import { themeModes } from '../theme/preferences'
import { Icon, type IconName } from './icon'

const options: Record<
  (typeof themeModes)[number],
  { label: 'themeLight' | 'themeDark' | 'themeSystem'; icon: IconName }
> = {
  light: { label: 'themeLight', icon: 'sun' },
  dark: { label: 'themeDark', icon: 'moon' },
  system: { label: 'themeSystem', icon: 'monitor' },
}

export function ThemeSwitcher({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation()
  const group = useId()
  const { mode, setMode } = useTheme()
  return (
    <fieldset className="min-w-0">
      <legend className={compact ? 'sr-only' : 'mb-2 text-sm font-semibold'}>{t('theme')}</legend>
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        {themeModes.map((value) => (
          <label key={value} className="relative min-w-0 cursor-pointer">
            <input
              type="radio"
              name={group}
              value={value}
              checked={mode === value}
              onChange={() => setMode(value)}
              data-focus-proxy=""
              className="peer sr-only"
            />
            <span className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-md px-1 py-2 text-center text-xs font-medium wrap-anywhere text-muted-foreground peer-checked:bg-surface peer-checked:text-accent-foreground hover:text-foreground">
              <Icon name={options[value].icon} className="size-4" />
              {t(options[value].label)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function ThemePicker() {
  const { t } = useTranslation()
  const { mode } = useTheme()
  const anchor = useRef<HTMLButtonElement>(null)
  const id = useId()
  const [open, setOpen] = useState(false)
  const label = t('theme') + ': ' + t(options[mode].label)
  return (
    <div className="static w-fit">
      <IconButton ref={anchor} aria-label={label} title={label} aria-haspopup="dialog"
        aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(true)}>
        <Icon name={options[mode].icon} className="size-[22px]" />
      </IconButton>
      <AdaptivePanel id={id} anchor={anchor} open={open} onClose={() => setOpen(false)} title={t('theme')}>
        {open && <ThemeSwitcher compact />}
      </AdaptivePanel>
    </div>
  )
}

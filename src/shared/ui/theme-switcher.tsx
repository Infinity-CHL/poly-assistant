import { useTheme } from '../theme/theme-context'
import { themeModes } from '../theme/preferences'
import { Icon, type IconName } from './icon'

const options: Record<
  (typeof themeModes)[number],
  { label: string; icon: IconName }
> = {
  light: { label: 'Светлая', icon: 'sun' },
  dark: { label: 'Тёмная', icon: 'moon' },
  system: { label: 'Системная', icon: 'monitor' },
}

export function ThemeSwitcher() {
  const { mode, setMode } = useTheme()
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold">Тема оформления</legend>
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        {themeModes.map((value) => (
          <label key={value} className="relative min-w-0 cursor-pointer">
            <input
              type="radio"
              name="theme"
              value={value}
              checked={mode === value}
              onChange={() => setMode(value)}
              className="peer sr-only"
            />
            <span className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-md px-1 py-2 text-center text-xs font-medium wrap-anywhere text-muted-foreground peer-checked:bg-surface peer-checked:text-accent-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-focus hover:text-foreground">
              <Icon name={options[value].icon} className="size-4" />
              {options[value].label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

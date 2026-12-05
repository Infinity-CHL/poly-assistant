import { useId } from 'react'
import { Icon, type IconName } from './icon'

export function PreferenceToggle({
  title,
  description,
  checked,
  onChange,
  icon,
}: {
  title: string
  description?: string
  checked: boolean
  onChange: (checked: boolean) => void
  icon?: IconName
}) {
  const id = useId()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={id + '-title'}
      aria-describedby={description ? id + '-description' : undefined}
      onClick={() => onChange(!checked)}
      className="motion-item flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md p-2 text-left hover:bg-muted"
    >
      {icon && (
        <Icon name={icon} className="preference-icon text-accent-foreground" />
      )}
      <span className="min-w-0 flex-1 wrap-anywhere">
        <span id={id + '-title'} className="block text-sm font-semibold">
          {title}
        </span>
        {description && (
          <span
            id={id + '-description'}
            className="block text-xs text-muted-foreground"
          >
            {description}
          </span>
        )}
      </span>
      <span aria-hidden="true" className="preference-track">
        <span />
      </span>
    </button>
  )
}

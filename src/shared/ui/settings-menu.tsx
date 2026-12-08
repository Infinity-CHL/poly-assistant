import { useId, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Icon, type IconName } from './icon'

export function SettingsGroup({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="min-w-0">
      <h2
        id={id}
        className="mb-2 px-2 text-sm font-semibold text-muted-foreground wrap-anywhere"
      >
        {title}
      </h2>
      <ul
        data-winter-cap
        className="divide-y divide-border rounded-xl bg-surface px-2"
      >
        {children}
      </ul>
    </section>
  )
}

export function SettingsRow({
  to,
  title,
  icon,
  value,
}: {
  to: string
  title: string
  icon: IconName
  value?: string
}) {
  return (
    <li className="min-w-0">
      <Link
        to={to}
        className="motion-item grid min-h-14 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-2 py-2 hover:bg-muted"
      >
        <Icon
          name={icon}
          className="settings-row-icon text-accent-foreground"
        />
        <span className="min-w-0 wrap-anywhere">
          <span className="block text-sm font-semibold">{title}</span>
          {value && (
            <span className="block text-xs text-muted-foreground">{value}</span>
          )}
        </span>
        <Icon
          name="right"
          className="settings-row-chevron text-muted-foreground"
        />
      </Link>
    </li>
  )
}

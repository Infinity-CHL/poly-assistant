import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Spinner } from './spinner'
import { Button } from './button'
import { Icon, type IconName } from './icon'
import { PolyPersona } from './poly-persona'

export function FormNotice({ tone, id, children }: {
  tone: 'error' | 'success'
  id?: string
  children: ReactNode
}) {
  return (
    <p id={id} role={tone === 'error' ? 'alert' : 'status'}
      className={tone === 'error'
        ? 'motion-notice rounded-md bg-destructive-surface p-3 text-destructive wrap-anywhere'
        : 'motion-notice rounded-md bg-success-surface p-3 text-success wrap-anywhere'}>
      {children}
    </p>
  )
}

export function LoadingState({ label }: { label?: string }) {
  const { t } = useTranslation()
  return (
    <p
      role="status"
      className="flex min-h-11 items-center gap-3 text-sm text-muted-foreground"
    >
      <Spinner />
      {label ?? t('loading')}
    </p>
  )
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string
  description: string
  icon?: IconName
  action?: ReactNode
}) {
  return (
    <div className="motion-reveal min-w-0 rounded-xl border border-border bg-surface p-6 wrap-anywhere sm:p-8">
      {icon ? (
        <span className="mb-4 grid size-11 place-items-center rounded-md bg-accent text-accent-foreground">
          <Icon name={icon} variant="bold-duotone" className="size-6" />
        </span>
      ) : (
        <PolyPersona className="mb-3" />
      )}
      <h2 className="text-h3 font-semibold">{title}</h2>
      <p className="mt-2 max-w-prose text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({
  message,
  retry,
}: {
  message: string
  retry?: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="motion-notice rounded-lg bg-destructive-surface p-4 text-destructive">
      <p role="alert" className="flex items-start gap-2 wrap-anywhere">
        <Icon name="error" />
        {message}
      </p>
      {retry && (
        <Button variant="outline" className="mt-3" onClick={retry}>
          {t('retry')}
        </Button>
      )}
    </div>
  )
}

export function OfflineState() {
  const { t } = useTranslation()
  return (
    <p
      role="status"
      className="motion-notice flex items-center gap-2 rounded-md bg-warning-surface px-3 py-2 text-sm text-warning"
    >
      <Icon name="wifi" />
      {t('offline')}
    </p>
  )
}

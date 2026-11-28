import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/utils'
import { Button } from './button'
import { Icon, type IconName } from './icon'
import { PolyPersona } from './poly-persona'

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-5 shrink-0 rounded-full border-2 border-control-border border-t-primary motion-safe:animate-spin',
        className,
      )}
    />
  )
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block h-4 rounded-md bg-muted motion-safe:animate-pulse',
        className,
      )}
    />
  )
}

export function LoadingState({ label = 'Загрузка…' }: { label?: string }) {
  return (
    <p
      role="status"
      className="flex min-h-11 items-center gap-3 text-sm text-muted-foreground"
    >
      <Spinner />
      {label}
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
    <div className="min-w-0 rounded-xl border border-border bg-surface p-6 wrap-anywhere sm:p-8">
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
  return (
    <div className="rounded-lg bg-destructive-surface p-4 text-destructive">
      <p role="alert" className="flex items-start gap-2 wrap-anywhere">
        <Icon name="error" />
        {message}
      </p>
      {retry && (
        <Button variant="outline" className="mt-3" onClick={retry}>
          Повторить
        </Button>
      )}
    </div>
  )
}

export function OfflineState() {
  return (
    <p
      role="status"
      className="flex items-center gap-2 rounded-md bg-warning-surface px-3 py-2 text-sm text-warning"
    >
      <Icon name="wifi" />
      Нет сети. Доступна оболочка приложения.
    </p>
  )
}

import type { ComponentProps } from 'react'
import { cn } from '@/shared/lib/utils'

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-xl border border-border bg-surface p-4 sm:p-6',
        className,
      )}
      {...props}
    />
  )
}

const tones = {
  neutral: 'bg-muted text-muted-foreground',
  brand: 'bg-accent text-accent-foreground',
  success: 'bg-success-surface text-success',
  warning: 'bg-warning-surface text-warning',
  destructive: 'bg-destructive-surface text-destructive',
  info: 'bg-info-surface text-info',
}

export function Badge({
  tone = 'neutral',
  className,
  ...props
}: ComponentProps<'span'> & { tone?: keyof typeof tones }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-1 text-xs leading-tight font-medium',
        tones[tone],
        className,
      )}
      {...props}
    />
  )
}

export function Avatar({
  name,
  className,
  decorative = true,
}: {
  name?: string | null
  className?: string
  decorative?: boolean
}) {
  const initials =
    name
      ?.trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => Array.from(part)[0])
      .join('')
      .toLocaleUpperCase('ru') || 'С'
  return (
    <span
      aria-hidden={decorative || undefined}
      className={cn(
        'grid size-9 place-items-center rounded-full bg-accent text-sm font-semibold text-accent-foreground',
        className,
      )}
    >
      {initials}
    </span>
  )
}

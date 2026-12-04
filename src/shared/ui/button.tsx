import type { ComponentProps } from 'react'
import { Link } from 'react-router'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/shared/lib/utils'
import { Spinner } from './spinner'

const buttonVariants = cva(
  'motion-control inline-flex min-h-11 max-w-full shrink-0 items-center wrap-anywhere justify-center gap-2 rounded-full px-4 py-2 text-sm leading-snug font-semibold disabled:cursor-not-allowed disabled:bg-muted disabled:bg-none disabled:text-muted-foreground',
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground [background-image:var(--button-gradient)] hover:bg-primary-hover hover:[background-image:none] active:bg-primary-active',
        secondary:
          'bg-accent text-accent-foreground hover:bg-muted active:bg-assistant-surface',
        destructive:
          'bg-destructive text-surface hover:opacity-90 active:opacity-80 dark:bg-destructive',
        outline:
          'border border-control-border bg-surface text-foreground hover:bg-muted active:bg-accent',
        ghost: 'text-foreground hover:bg-muted active:bg-accent',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

export function Button({
  className,
  variant,
  appearance = 'button',
  type = 'button',
  disabled,
  loading = false,
  children,
  ...props
}: ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    loading?: boolean
    appearance?: 'button' | 'content'
  }) {
  return (
    <button
      type={type}
      className={cn(
        appearance === 'content'
          ? 'motion-item max-w-full'
          : buttonVariants({ variant }),
        className,
      )}
      {...props}
      aria-busy={loading || props['aria-busy']}
      disabled={disabled || loading}
    >
      {loading && <Spinner className="size-4" />}
      {children}
    </button>
  )
}

export function IconButton({
  className,
  ...props
}: ComponentProps<typeof Button> & { 'aria-label': string }) {
  return (
    <Button
      variant="ghost"
      {...props}
      className={cn('size-11 min-h-11 px-0', className)}
    />
  )
}

export function ButtonLink({
  className,
  variant,
  ...props
}: ComponentProps<typeof Link> & VariantProps<typeof buttonVariants>) {
  return (
    <Link className={cn(buttonVariants({ variant }), className)} {...props} />
  )
}

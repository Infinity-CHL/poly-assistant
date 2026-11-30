import type { ComponentProps } from 'react'
import { Link } from 'react-router'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/shared/lib/utils'

const buttonVariants = cva(
  'motion-control inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm leading-snug font-semibold disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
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
  type = 'button',
  disabled,
  loading = false,
  children,
  ...props
}: ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { loading?: boolean }) {
  return (
    <button
      type={type}
      className={cn(buttonVariants({ variant }), className)}
      {...props}
      aria-busy={loading || undefined}
      disabled={disabled || loading}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="size-4 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin"
        />
      )}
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

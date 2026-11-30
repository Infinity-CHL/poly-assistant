import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/utils'

export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'block h-4 max-w-full rounded-md bg-muted motion-safe:animate-[skeleton-pulse_2.4s_ease-in-out_infinite]',
        className,
      )}
    />
  )
}

export function SkeletonStatus({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

import { cn } from '@/shared/lib/utils'

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-5 shrink-0 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin',
        className,
      )}
    />
  )
}

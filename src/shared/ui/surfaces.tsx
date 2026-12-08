import { useLayoutEffect, useRef, type ComponentProps } from 'react'
import { cn } from '@/shared/lib/utils'

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-winter-cap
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
  image,
}: {
  name?: string | null
  className?: string
  decorative?: boolean
  image?: Blob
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
        'grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-accent text-sm font-semibold text-accent-foreground',
        className,
      )}
    >
      {image ? <AvatarPhoto image={image} /> : initials}
    </span>
  )
}

function AvatarPhoto({ image }: { image: Blob }) {
  const ref = useRef<HTMLImageElement>(null)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    const url = URL.createObjectURL(image)
    node.src = url
    return () => {
      node.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [image])
  return <img ref={ref} alt="" className="size-full object-cover" />
}

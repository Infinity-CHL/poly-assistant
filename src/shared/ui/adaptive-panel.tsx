import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { IconButton } from './button'
import { Icon } from './icon'
import { MotionDialog } from './motion-dialog'
import { cn } from '@/shared/lib/utils'

function onBackdrop(event: PointerEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const { top, bottom, left, right } =
    event.currentTarget.getBoundingClientRect()
  return (
    event.clientX < left ||
    event.clientX >= right ||
    event.clientY < top ||
    event.clientY >= bottom
  )
}

export function AdaptivePanel({
  open,
  onClose,
  title,
  children,
  anchor,
  id,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  anchor?: RefObject<HTMLElement | null>
  id?: string
}) {
  const titleId = useId()
  const touch = useRef<{ id: number; x: number; y: number }>(null)
  const backdrop = useRef<number | null>(null)
  const [position, setPosition] = useState<CSSProperties>()

  useEffect(() => {
    if (!open) return
    const visual = window.visualViewport
    function fit() {
      const field = anchor?.current?.getBoundingClientRect()
      const height = visual?.height ?? innerHeight
      setPosition({
        '--panel-height': height + 'px',
        '--panel-bottom':
          Math.max(0, innerHeight - height - (visual?.offsetTop ?? 0)) + 'px',
        '--panel-left': field
          ? Math.max(8, Math.min(field.left, innerWidth - 360)) + 'px'
          : undefined,
        '--panel-top': field
          ? Math.max(8, Math.min(field.bottom + 8, height - 460)) + 'px'
          : undefined,
      } as CSSProperties)
    }
    fit()
    visual?.addEventListener('resize', fit)
    visual?.addEventListener('scroll', fit)
    window.addEventListener('resize', fit)
    return () => {
      visual?.removeEventListener('resize', fit)
      visual?.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
    }
  }, [open, anchor])

  return (
    <MotionDialog
      id={id}
      open={open}
      onDismiss={onClose}
      aria-labelledby={titleId}
      className={cn('adaptive-panel', anchor && 'adaptive-panel-anchored')}
      style={position}
      onPointerDown={(event) => {
        backdrop.current =
          event.isPrimary && event.button === 0 && onBackdrop(event)
            ? event.pointerId
            : null
      }}
      onPointerUp={(event) => {
        const pressed = backdrop.current
        backdrop.current = null
        if (pressed === event.pointerId && onBackdrop(event)) onClose()
      }}
      onPointerCancel={() => {
        backdrop.current = null
      }}
    >
      <div
        className="adaptive-panel-heading flex items-center justify-between gap-2"
        onPointerDown={(event) => {
          if (
            event.pointerType !== 'touch' ||
            !event.isPrimary ||
            (event.target as Element).closest('button')
          )
            return
          touch.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
          }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerUp={(event) => {
          const start = touch.current
          touch.current = null
          if (
            start?.id === event.pointerId &&
            matchMedia('(max-width: 39.99rem)').matches &&
            event.clientY - start.y >= 55 &&
            event.clientY - start.y > Math.abs(event.clientX - start.x) * 1.5
          )
            onClose()
        }}
        onLostPointerCapture={() => {
          touch.current = null
        }}
      >
        <h2 id={titleId} className="text-h3 font-semibold wrap-anywhere">
          {title}
        </h2>
        <IconButton aria-label="Закрыть" onClick={onClose}>
          <Icon name="close" />
        </IconButton>
      </div>
      {children}
    </MotionDialog>
  )
}

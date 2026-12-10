import { useTranslation } from 'react-i18next'
import { useEffect, useRef, type PointerEvent } from 'react'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import { ChatHistory } from './chat-history'

function outsidePanel(event: PointerEvent<HTMLDialogElement>) {
  const { left, right, top, bottom } =
    event.currentTarget.getBoundingClientRect()
  return (
    event.clientX < left ||
    event.clientX >= right ||
    event.clientY < top ||
    event.clientY >= bottom
  )
}

export function ChatHistoryPanel({
  open,
  generation,
  onDismiss,
}: {
  open: boolean
  generation: number
  onDismiss: () => void
}) {
  const { t: releaseT } = useTranslation('releaseUi')
  const gesture = useRef<{
    id: number
    x: number
    y: number
    outside: boolean
  }>(null)

  useEffect(() => {
    if (!open) return
    const desktop = window.matchMedia('(min-width: 64rem)')
    const fit = () => {
      if (desktop.matches) onDismiss()
    }
    desktop.addEventListener('change', fit)
    fit()
    return () => desktop.removeEventListener('change', fit)
  }, [open, onDismiss])

  return (
    <MotionDialog
      id="assistant-history-panel"
      open={open}
      aria-label={releaseT("history")}
      className="app-chat-history m-0 w-80 max-w-[86vw] overflow-hidden rounded-r-xl border border-border bg-surface p-4 text-foreground backdrop:bg-black/45"
      onDismiss={onDismiss}
      onPointerDown={(event) => {
        gesture.current = null
        if (
          !event.isPrimary ||
          event.button !== 0 ||
          !(event.target instanceof Element) ||
          event.target.closest('dialog') !== event.currentTarget
        )
          return
        const outside =
          event.target === event.currentTarget && outsidePanel(event)
        if (outside || event.pointerType === 'touch') {
          gesture.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            outside,
          }
        }
      }}
      onPointerUp={(event) => {
        const start = gesture.current
        gesture.current = null
        if (!start || start.id !== event.pointerId) return
        const dx = start.x - event.clientX
        const dy = Math.abs(start.y - event.clientY)
        if (start.outside) {
          if (
            event.target === event.currentTarget &&
            outsidePanel(event) &&
            Math.hypot(dx, dy) < 12
          )
            onDismiss()
        } else if (dx >= 60 && dx > dy * 1.5) {
          onDismiss()
        }
      }}
      onPointerCancel={() => {
        gesture.current = null
      }}
    >
      <div className="flex h-full min-h-0 flex-col gap-3">
        <ChatHistory key={generation} onSelect={onDismiss} close={onDismiss} />
      </div>
    </MotionDialog>
  )
}

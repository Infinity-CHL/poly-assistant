import { useLayoutEffect, useRef, type ComponentProps } from 'react'
import { cn } from '@/shared/lib/utils'

export function MotionDialog({
  open,
  onDismiss,
  className,
  ...props
}: Omit<ComponentProps<'dialog'>, 'open' | 'onCancel' | 'onClose'> & {
  open: boolean
  onDismiss: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element) return
    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  }, [open])

  return (
    <dialog
      {...props}
      ref={dialog}
      inert={!open}
      className={cn('motion-dialog', className)}
      onCancel={(event) => {
        event.stopPropagation()
        event.preventDefault()
        onDismiss()
      }}
    />
  )
}

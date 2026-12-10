import { useId, useState, type ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/shared/lib/utils'
import { Icon } from './icon'

const field =
  'min-h-11 w-full min-w-0 rounded-md border border-control-border bg-surface px-3 py-2 text-base text-foreground placeholder:text-muted-foreground aria-invalid:border-destructive disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground'

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(field, className)} {...props} />
}

export function SearchInput({
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'type'>) {
  return (
    <span className="relative block min-w-0">
      <Icon
        name="search"
        className="pointer-events-none absolute left-3 top-3 text-muted-foreground"
      />
      <Input {...props} type="search" className={cn('pl-10', className)} />
    </span>
  )
}

export function PasswordInput({
  id,
  label,
  className,
  confirmation = false,
  onVisibilityChange,
  ...props
}: Omit<ComponentProps<'input'>, 'type'> & {
  label: string
  confirmation?: boolean
  onVisibilityChange?: (visible: boolean) => void
}) {
  const { t } = useTranslation()
  const [visible, setVisible] = useState(false)
  const fallbackId = useId()
  const fieldId = id ?? fallbackId
  const visibilityLabel = confirmation
    ? visible ? 'hideConfirmation' : 'showConfirmation'
    : visible ? 'hidePassword' : 'showPassword'
  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={fieldId}>{label}</label>
      <span className="relative block min-w-0">
        <Input
          {...props}
          id={fieldId}
          type={visible ? 'text' : 'password'}
          className={cn('pr-12', className)}
        />
        <button
          type="button"
          className="motion-item absolute inset-y-0 right-0 grid min-h-11 w-11 place-items-center rounded-md text-muted-foreground hover:text-foreground"
          aria-label={t(visibilityLabel)}
          onClick={() => {
            setVisible(!visible)
            onVisibilityChange?.(!visible)
          }}
        >
          <Icon name={visible ? 'eyeClosed' : 'eye'} />
        </button>
      </span>
    </div>
  )
}

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn(field, 'pr-6', className)} {...props} />
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(field, 'resize-y', className)} {...props} />
}

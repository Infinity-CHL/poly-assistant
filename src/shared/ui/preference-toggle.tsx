import { useId } from 'react'

export function PreferenceToggle({
  title,
  description,
  checked,
  onChange,
}: {
  title: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const descriptionId = useId()
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2">
      <span className="min-w-0">
        <span className="block wrap-anywhere text-sm font-semibold">
          {title}
        </span>
        <span
          id={descriptionId}
          className="block text-sm text-muted-foreground"
        >
          {description}
        </span>
      </span>
      <input
        type="checkbox"
        aria-label={title}
        aria-describedby={descriptionId}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-5 shrink-0 accent-primary"
      />
    </label>
  )
}

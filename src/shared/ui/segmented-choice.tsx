import { useId, type ReactNode } from 'react'

export function SegmentedChoice<Value extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: Value
  options: readonly { value: Value; label: ReactNode }[]
  onChange: (value: Value) => void
}) {
  const name = useId()
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold">{label}</legend>
      <div className="segmented-choice grid gap-1 rounded-lg bg-muted p-1">
        {options.map((option) => (
          <label key={option.value} className="relative min-w-0 cursor-pointer">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              data-focus-proxy=""
              className="peer sr-only"
            />
            <span className="motion-item grid min-h-11 place-items-center rounded-md border border-transparent px-1 py-1 text-center text-xs font-semibold wrap-anywhere tabular-nums text-foreground peer-checked:border-control-border peer-checked:bg-surface peer-checked:text-accent-foreground hover:bg-surface">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

import { useId, useState } from 'react'
import { matchesGroup } from '@/entities/schedule'
import { SearchInput } from '@/shared/ui/fields'

export function GroupPicker({
  groups,
  value,
  onChange,
}: {
  groups: { id: string; code: string }[]
  value: string
  onChange: (group: string) => void
}) {
  const name = useId()
  const [search, setSearch] = useState('')
  const selected = groups.find((group) => group.id === value)
  const matches = groups.filter((group) => matchesGroup(group.code, search))
  return (
    <fieldset className="motion-reveal min-w-0">
      <legend className="mb-1 font-semibold">Учебная группа</legend>
      {selected && (
        <p className="mb-2 text-sm text-accent-foreground">
          Выбрана группа {selected.code}
        </p>
      )}
      <SearchInput
        aria-label="Поиск учебной группы"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Например, 261-322"
        maxLength={40}
      />
      <p className="my-2 text-sm text-muted-foreground" role="status">
        {search.trim()
          ? 'Найдено групп — ' + matches.length
          : 'Доступно групп — ' + groups.length}
      </p>
      {matches.length > 0 && (
        <div className="grid max-h-44 grid-cols-2 gap-1 overflow-y-auto rounded-lg border border-border p-1 sm:grid-cols-3">
          {matches.map((group) => (
            <label key={group.id} className="relative min-w-0 cursor-pointer">
              <input
                className="peer sr-only"
                type="radio"
                name={name}
                value={group.id}
                checked={group.id === value}
                onChange={() => onChange(group.id)}
              />
              <span className="flex min-h-11 items-center justify-center rounded-md px-1 text-center text-sm font-medium wrap-anywhere hover:bg-muted peer-checked:bg-accent peer-checked:text-accent-foreground peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[-2px] peer-focus-visible:outline-focus">
                {group.code}
              </span>
            </label>
          ))}
        </div>
      )}
      {search.trim() && !matches.length && (
        <p className="text-sm text-muted-foreground">
          По этому коду групп нет.
        </p>
      )}
    </fieldset>
  )
}

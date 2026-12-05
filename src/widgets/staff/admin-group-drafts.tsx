import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { scheduleQueries } from '@/entities/schedule'
import { Button } from '@/shared/ui/button'
import { Input } from '@/shared/ui/fields'
import { ErrorState, LoadingState } from '@/shared/ui/states'
import { GroupDrafts } from './group-drafts'

export function AdminGroupDrafts({ owner }: { owner: string }) {
  const [selected, setSelected] = useState('')
  const [query, setQuery] = useState('')
  const groups = useQuery(scheduleQueries.groups(owner))
  const match = groups.data?.find(
    ({ code }) =>
      code.toLocaleLowerCase('ru') === query.trim().toLocaleLowerCase('ru'),
  )

  return (
    <section aria-labelledby="admin-groups" className="space-y-3">
      <h2 id="admin-groups" className="text-h2 font-semibold wrap-anywhere">
        Объявления и мероприятия
      </h2>
      {groups.isPending && <LoadingState />}
      {groups.isError && <ErrorState message="Список групп недоступен." />}
      {groups.data && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (match) setSelected(match.id)
          }}
        >
          <label className="grid min-w-0 flex-1 basis-40 gap-1">
            Группа
            <Input
              placeholder="Например, 261-322"
              maxLength={40}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <Button type="submit" disabled={!match}>
            Открыть черновики
          </Button>
        </form>
      )}
      {selected && (
        <GroupDrafts key={selected} owner={owner} group={selected} />
      )}
    </section>
  )
}

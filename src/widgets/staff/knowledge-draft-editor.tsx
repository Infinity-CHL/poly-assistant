import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  adminKnowledgeDraftQuery,
  saveAdminKnowledgeDraft,
  type EditorialDraft,
} from '@/entities/staff'
import { moscowDateLabel, moscowClock } from '@/shared/lib/student-date'
import { Button } from '@/shared/ui/button'
import { Input, Textarea } from '@/shared/ui/fields'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function KnowledgeDraftEditor({
  owner,
  slug,
  onClose,
}: {
  owner: string
  slug: string
  onClose: () => void
}) {
  const query = adminKnowledgeDraftQuery(owner, slug)
  const { data, isPending, isError, refetch } = useQuery(query)
  const cache = useQueryClient()
  const [values, setValues] = useState<EditorialDraft | null>(null)
  const [saved, setSaved] = useState(false)
  const draft = values ?? data
  const write = useMutation({
    mutationFn: (revision: EditorialDraft) =>
      saveAdminKnowledgeDraft(slug, revision),
    async onSuccess() {
      await cache.invalidateQueries({ queryKey: query.queryKey })
      setValues(null)
      setSaved(true)
    },
  })
  const fields = ['title', 'summary', 'reviewNote'] as const
  const labels = {
    title: 'Заголовок',
    summary: 'Краткий ответ',
    reviewNote: 'Заметка о проверке',
  }
  return (
    <section
      className="space-y-3 border-t border-border pt-3"
      aria-label="Редактирование карточки"
    >
      {isPending && <LoadingState />}
      {isError && (
        <>
          <ErrorState
            message="Карточка недоступна."
            retry={() => void refetch()}
          />
          <Button variant="ghost" onClick={onClose}>
            Закрыть
          </Button>
        </>
      )}
      {draft && !isError && (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            if (
              !values ||
              write.isPending ||
              fields.some((field) => !draft[field].trim())
            )
              return
            write.mutate(draft)
          }}
        >
          {draft.sourceUrl && (
            <a
              className="wrap-anywhere underline"
              href={draft.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Официальный источник
            </a>
          )}
          {!!draft.revision && (
            <p className="text-sm text-muted-foreground">
              Редакция {draft.revision}
              {draft.savedAt &&
                ' · ' +
                  moscowDateLabel(new Date(draft.savedAt)) +
                  ', ' +
                  moscowClock(draft.savedAt)}
            </p>
          )}
          {draft.sourceChanged && (
            <p>
              Исходная карточка обновлялась. Сверь редакцию с источником перед
              сохранением.
            </p>
          )}
          {fields.map((field) => {
            const Field = field === 'title' ? Input : Textarea
            return (
              <label key={field} className="grid min-w-0 gap-1">
                {labels[field]}
                <Field
                  required
                  maxLength={field === 'title' ? 240 : 600}
                  disabled={write.isPending}
                  value={draft[field]}
                  onChange={(event) => {
                    setSaved(false)
                    setValues({ ...draft, [field]: event.target.value })
                  }}
                />
              </label>
            )
          })}
          {saved && <p role="status">Редакция сохранена в черновике.</p>}
          {write.isError && (
            <ErrorState message="Редакция не сохранена. Если карточку изменили, открой её снова." />
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!values} loading={write.isPending}>
              Сохранить редакцию
            </Button>
            <Button
              variant="ghost"
              disabled={write.isPending}
              onClick={onClose}
            >
              Закрыть
            </Button>
          </div>
        </form>
      )}
    </section>
  )
}

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  groupDraftsQuery,
  saveGroupDraft,
  type GroupDraft,
} from '@/entities/staff'
import {
  moscowDay,
  moscowClock,
  moscowDateLabel,
} from '@/shared/lib/student-date'
import { moscowInstant } from '@/shared/lib/moscow-date'
import { Button } from '@/shared/ui/button'
import { Input, Textarea } from '@/shared/ui/fields'
import { Card } from '@/shared/ui/surfaces'
import { ErrorState, LoadingState } from '@/shared/ui/states'

type Editor = Omit<GroupDraft, 'starts_at'> & { time: string }

export function GroupDrafts({
  owner,
  group,
}: {
  owner: string
  group: string
}) {
  const query = groupDraftsQuery(owner, group)
  const { data, isPending, isError } = useQuery(query)
  const cache = useQueryClient()
  const [editor, setEditor] = useState<Editor | null>(null)
  const [saved, setSaved] = useState(false)
  const [invalidTime, setInvalidTime] = useState(false)
  const write = useMutation({
    mutationFn: (draft: GroupDraft) => saveGroupDraft(group, draft),
    async onSuccess() {
      await cache.invalidateQueries({ queryKey: query.queryKey })
      setSaved(true)
      setEditor(null)
    },
  })

  function edit(row?: GroupDraft) {
    write.reset()
    setSaved(false)
    setInvalidTime(false)
    setEditor(
      row
        ? {
            ...row,
            time: row.starts_at
              ? moscowDay(new Date(row.starts_at)) +
                'T' +
                moscowClock(row.starts_at)
              : '',
          }
        : {
            id: crypto.randomUUID(),
            kind: 'announcement',
            title: '',
            body: '',
            revision: 0,
            time: '',
          },
    )
  }

  return (
    <section aria-label="Групповые черновики" className="space-y-3">
      <h2 className="text-h2 font-semibold wrap-anywhere">
        Групповые черновики
      </h2>
      {isPending && <LoadingState />}
      {isError && <ErrorState message="Черновики группы недоступны." />}
      {saved && <p role="status">Черновик сохранён.</p>}
      {data && !isError && (
        <>
          {!editor && (
            <Button variant="secondary" onClick={() => edit()}>
              Новый черновик
            </Button>
          )}
          {editor && (
            <Card>
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault()
                  if (
                    write.isPending ||
                    !editor.title.trim() ||
                    !editor.body.trim()
                  )
                    return
                  const { time, ...draft } = editor
                  try {
                    const starts_at =
                      draft.kind === 'event'
                        ? moscowInstant(time.slice(0, 10), time.slice(11, 16))
                        : null
                    setInvalidTime(false)
                    write.mutate({ ...draft, starts_at })
                  } catch {
                    setInvalidTime(true)
                  }
                }}
              >
                <fieldset
                  disabled={write.isPending}
                  className="flex flex-wrap gap-2"
                >
                  <legend className="sr-only">Тип черновика</legend>
                  {(['announcement', 'event'] as const).map((kind) => (
                    <Button
                      key={kind}
                      aria-pressed={editor.kind === kind}
                      variant={editor.kind === kind ? 'secondary' : 'outline'}
                      onClick={() => setEditor({ ...editor, kind })}
                    >
                      {kind === 'announcement' ? 'Объявление' : 'Мероприятие'}
                    </Button>
                  ))}
                </fieldset>
                <label className="grid gap-1">
                  Заголовок
                  <Input
                    required
                    maxLength={120}
                    value={editor.title}
                    disabled={write.isPending}
                    onChange={(event) =>
                      setEditor({ ...editor, title: event.target.value })
                    }
                  />
                </label>
                {editor.kind === 'event' && (
                  <label className="grid gap-1">
                    Начало по Москве
                    <Input
                      type="datetime-local"
                      required
                      value={editor.time}
                      disabled={write.isPending}
                      onChange={(event) =>
                        setEditor({ ...editor, time: event.target.value })
                      }
                    />
                  </label>
                )}
                <label className="grid gap-1">
                  Текст
                  <Textarea
                    required
                    rows={3}
                    maxLength={1000}
                    value={editor.body}
                    disabled={write.isPending}
                    onChange={(event) =>
                      setEditor({ ...editor, body: event.target.value })
                    }
                  />
                </label>
                {(invalidTime || write.isError) && (
                  <ErrorState
                    message={
                      invalidTime
                        ? 'Укажи корректную дату и время.'
                        : 'Не удалось сохранить черновик. Если его уже изменили, открой актуальную версию.'
                    }
                  />
                )}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" loading={write.isPending}>
                    Сохранить черновик
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={write.isPending}
                    onClick={() => setEditor(null)}
                  >
                    Отмена
                  </Button>
                </div>
              </form>
            </Card>
          )}
          {data.length === 0 && !editor && <p>Черновиков пока нет.</p>}
          <ul className="grid gap-2">
            {data.map((row) => (
              <li key={row.id}>
                <Card className="wrap-anywhere">
                  <h3 className="font-semibold">{row.title}</h3>
                  <p className="text-sm text-muted-foreground">
                    {row.kind === 'event' ? 'Мероприятие' : 'Объявление'}
                  </p>
                  {row.starts_at && (
                    <time dateTime={row.starts_at} className="block text-sm">
                      {moscowDateLabel(new Date(row.starts_at))},{' '}
                      {moscowClock(row.starts_at)}
                    </time>
                  )}
                  <p className="whitespace-pre-wrap">{row.body}</p>
                  <Button
                    variant="ghost"
                    disabled={write.isPending}
                    onClick={() => edit(row)}
                  >
                    Редактировать
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

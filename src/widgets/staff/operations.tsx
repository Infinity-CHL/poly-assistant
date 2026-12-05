import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { staffOperationsQuery } from '@/entities/staff'
import { moscowClock, moscowDateLabel } from '@/shared/lib/student-date'
import { Card } from '@/shared/ui/surfaces'
import { Button } from '@/shared/ui/button'
import { KnowledgeDraftEditor } from './knowledge-draft-editor'
import { ErrorState, LoadingState } from '@/shared/ui/states'

export function StaffOperations({ owner }: { owner: string }) {
  const [open, setOpen] = useState(false)
  const [draftSlug, setDraftSlug] = useState<string | null>(null)
  const result = useQuery({ ...staffOperationsQuery(owner), enabled: open })
  const data = result.isError ? null : result.data
  return (
    <details
      className="rounded-xl border border-border bg-surface p-4"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer rounded-md font-semibold wrap-anywhere">
        Данные и синхронизация
      </summary>
      {open && (
        <div className="mt-3 space-y-3">
          {result.isPending && <LoadingState />}
          {result.isError && (
            <ErrorState
              message="Операционный обзор недоступен."
              retry={() => void result.refetch()}
            />
          )}
          {data && (
            <>
              <Card className="space-y-2">
                <h2 className="text-h3 font-semibold wrap-anywhere">
                  Последние попытки синхронизации
                </h2>
                {data.sync.length ? (
                  <ul className="grid gap-1">
                    {data.sync.map((item) => (
                      <li key={item.id} className="wrap-anywhere">
                        <span>
                          {item.group} · {item.exam ? 'Экзамены' : 'Пары'} ·{' '}
                          {item.success ? 'Успешно' : 'Ошибка'}
                        </span>
                        <time
                          className="block text-sm text-muted-foreground"
                          dateTime={item.at}
                        >
                          {moscowDateLabel(new Date(item.at))},{' '}
                          {moscowClock(item.at)}
                        </time>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Попыток пока нет.</p>
                )}
              </Card>
              <Card className="space-y-2">
                <h2 className="text-h3 font-semibold wrap-anywhere">
                  Редакторские черновики
                </h2>
                {data.knowledge.length ? (
                  <ul className="list-disc space-y-1 ps-4">
                    {data.knowledge.map((item) => (
                      <li key={item.id} className="wrap-anywhere">
                        <Button
                          variant="ghost"
                          aria-expanded={draftSlug === item.id}
                          onClick={() =>
                            setDraftSlug(draftSlug === item.id ? null : item.id)
                          }
                        >
                          {item.title}
                        </Button>
                        {draftSlug === item.id && (
                          <KnowledgeDraftEditor
                            key={item.id}
                            owner={owner}
                            slug={item.id}
                            onClose={() => setDraftSlug(null)}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Черновиков пока нет.</p>
                )}
              </Card>
              <Card className="space-y-2">
                <h2 className="text-h3 font-semibold wrap-anywhere">
                  Модели ИИ за 30 дней
                </h2>
                {data.usage.length ? (
                  <ul className="grid gap-1">
                    {data.usage.map((item) => (
                      <li
                        key={item.provider + '/' + item.model}
                        className="wrap-anywhere"
                      >
                        {item.model} · запросов {item.attempts}
                        {item.tokens !== null &&
                          ' · учтено токенов ' + item.tokens}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Измерений пока нет.</p>
                )}
              </Card>
            </>
          )}
        </div>
      )}
    </details>
  )
}

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { knowledgeQueries } from '@/entities/knowledge'
import { queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
import { verifiedHttps } from '@/shared/lib/assistant-response'
import { Button } from '@/shared/ui/button'
import { SearchInput, Select } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { Badge, Card } from '@/shared/ui/surfaces'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { EmptyState, ErrorState } from '@/shared/ui/states'

const categories: Record<string, string> = {
  academic: 'Учебный процесс',
  documents: 'Справки и документы',
  dormitory: 'Общежития',
  navigation: 'Навигация',
  technical_support: 'Техническая поддержка',
  university_services: 'Услуги университета',
  regulations: 'Правила',
  faq: 'Частые вопросы',
}

function safeSource(value: string | null) {
  return value ? verifiedHttps(value) : undefined
}

export default function DocumentsPage() {
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [category, setCategory] = useState('')
  const filter = { category: category || undefined, limit: 100 }
  const query = useQuery(
    term
      ? knowledgeQueries.search(term, filter)
      : knowledgeQueries.list(filter),
  )

  const documents = readableQueryData(query)

  return (
    <>
      <p className="mb-6 max-w-prose text-muted-foreground wrap-anywhere">
        Проверенные инструкции Московского Политеха со ссылками на источники.
      </p>
      <Card className="mb-4">
        <form
          className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault()
            setTerm(search.trim())
          }}
        >
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Поиск
            <SearchInput
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                if (!event.target.value) setTerm('')
              }}
              placeholder="Например, справка об обучении"
              maxLength={120}
            />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Категория
            <Select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">Все категории</option>
              {Object.entries(categories).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <Button type="submit">Найти</Button>
        </form>
      </Card>
      {query.isPending && (
        <SkeletonStatus label="Загружаем карточки…">
          <Skeleton className="mb-3 h-5 w-32" />
          <div className="grid gap-2">
            {[0, 1, 2, 3].map((index) => (
              <div
                key={index}
                className="flex min-h-16 items-center gap-3 rounded-xl border border-border bg-surface px-3 py-3 sm:px-5"
              >
                <Skeleton className="size-10 shrink-0" />
                <div className="min-w-0 grow space-y-1">
                  <Skeleton className="h-5 w-24 rounded-full" />
                  <Skeleton className="h-6 w-3/4" />
                </div>
                <Skeleton className="size-4 shrink-0" />
              </div>
            ))}
          </div>
        </SkeletonStatus>
      )}
      {query.isError && (
        <ErrorState
          message={queryErrorMessage(query.error, 'Не удалось загрузить базу знаний.', Boolean(documents?.length))}
          retry={() => void query.refetch()}
        />
      )}
      {!query.isError && documents && !documents.length && (
        <EmptyState
          icon="documents"
          title="Карточки не найдены"
          description="Попробуй другой запрос или выбери все категории."
        />
      )}
      {Boolean(documents?.length) && (
        <p
          className="mb-3 text-sm text-muted-foreground tabular-nums"
          role="status"
        >
          Найдено карточек — {documents?.length}
        </p>
      )}
      <ul className="grid gap-2">
        {documents?.map((item) => {
          const answer = item.answer
          const record =
            answer && typeof answer === 'object' && !Array.isArray(answer)
              ? answer
              : null
          const summary =
            typeof record?.summary === 'string' ? record.summary : null
          const steps = Array.isArray(record?.steps)
            ? record.steps.filter((step) => typeof step === 'string')
            : []
          const notes = Array.isArray(record?.notes)
            ? record.notes.filter((note) => typeof note === 'string')
            : []
          const source = safeSource(item.source_url)
          return (
            <li
              key={item.id}
              data-winter-cap
              className="motion-reveal min-w-0 rounded-xl border border-border bg-surface"
            >
              <details className="motion-disclosure group">
                <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 rounded-xl px-3 py-3 hover:bg-muted sm:px-5 [&::-webkit-details-marker]:hidden">
                  <span className="grid size-10 shrink-0 place-items-center rounded-md bg-documents-surface text-documents-foreground">
                    <Icon
                      name="documents"
                      variant="bold-duotone"
                      className="size-6"
                    />
                  </span>
                  <span className="min-w-0 grow wrap-anywhere">
                    {item.category && (
                      <Badge className="mb-1 bg-documents-surface text-documents-foreground">
                        {categories[item.category] ?? item.category}
                      </Badge>
                    )}
                    <span className="block font-semibold">{item.title}</span>
                  </span>
                  <Icon
                    name="down"
                    className="motion-chevron text-muted-foreground group-open:rotate-180"
                  />
                </summary>
                <div className="max-w-prose space-y-3 px-4 pb-4 text-foreground wrap-anywhere sm:px-5 sm:pb-5">
                  {item.question && (
                    <p className="font-semibold">{item.question}</p>
                  )}
                  {summary && <p>{summary}</p>}
                  {!!steps.length && (
                    <ol className="list-decimal space-y-2 pl-5">
                      {steps.map((step, index) => (
                        <li key={index}>{step}</li>
                      ))}
                    </ol>
                  )}
                  {notes.map((note, index) => (
                    <p key={index}>{note}</p>
                  ))}
                  <div className="border-t border-border pt-2 text-sm">
                    {source && (
                      <a
                        className="inline-flex min-h-11 items-center gap-2 rounded-md font-semibold text-accent-foreground underline underline-offset-4"
                        href={source}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {item.source_title ?? 'Источник'}{' '}
                        <Icon name="external" className="size-4" />
                      </a>
                    )}
                    {item.verified_on && (
                      <p className="text-muted-foreground tabular-nums">
                        Проверено{' '}
                        <time dateTime={item.verified_on}>
                          {item.verified_on.split('-').reverse().join('.')}
                        </time>
                      </p>
                    )}
                  </div>
                </div>
              </details>
            </li>
          )
        })}
      </ul>
    </>
  )
}

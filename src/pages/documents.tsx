import { calendarDateLabel } from '@/shared/lib/student-date'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { common } from '@/shared/i18n/common'
import { useQuery } from '@tanstack/react-query'
import { englishKnowledgeEntry, isInsuranceSearch, knowledgeQueries } from '@/entities/knowledge'
import { routes } from '@/shared/config/routes'
import { queryErrorMessage, readableQueryData } from '@/shared/api/query-errors'
import { verifiedHttps } from '@/shared/lib/assistant-response'
import { Button, ButtonLink } from '@/shared/ui/button'
import { SearchInput, Select } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { Badge, Card } from '@/shared/ui/surfaces'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { EmptyState, ErrorState } from '@/shared/ui/states'

const categories: Record<string, keyof typeof common.ru> = {
  academic: 'catAcademic',
  documents: 'catDocuments',
  dormitory: 'catDormitory',
  navigation: 'catNavigation',
  technical_support: 'catTechnical',
  university_services: 'catServices',
  regulations: 'catRegulations',
  faq: 'catFaq',
}

function safeSource(value: string | null) {
  return value ? verifiedHttps(value) : undefined
}

export default function DocumentsPage() {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'en' ? 'en' : 'ru'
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
  const showInsurance = isInsuranceSearch(term) && (!category || category === 'documents')

  return (
    <>
      <p className="mb-6 max-w-prose text-muted-foreground wrap-anywhere">
        {t('knowledgeIntro')}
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
            {t('knowledgeSearch')}
            <SearchInput
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                if (!event.target.value) setTerm('')
              }}
              placeholder={t('knowledgePlaceholder')}
              maxLength={120}
            />
          </label>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            {t('knowledgeCategory')}
            <Select
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">{t('knowledgeAll')}</option>
              {Object.entries(categories).map(([key, label]) => (
                <option key={key} value={key}>
                  {t(label)}
                </option>
              ))}
            </Select>
          </label>
          <Button type="submit">{t('knowledgeFind')}</Button>
        </form>
      </Card>
      {query.isPending && (
        <SkeletonStatus label={t('knowledgeLoading')}>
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
          message={queryErrorMessage(
            query.error,
            t('knowledgeError'),
            Boolean(documents?.length),
            language,
          )}
          retry={() => void query.refetch()}
        />
      )}
      {showInsurance && (
        <Card className="mb-3">
          <ButtonLink variant="ghost" to={routes.internationalApp + '/insurance'}>
            {t('insurance', { ns: 'international' })}
          </ButtonLink>
        </Card>
      )}
      {!query.isError && documents && !documents.length && !showInsurance && (
        <EmptyState
          icon="documents"
          title={t('knowledgeEmpty')}
          description={t('knowledgeEmptyHint')}
        />
      )}
      {Boolean(documents?.length) && (
        <p
          className="mb-3 text-sm text-muted-foreground tabular-nums"
          role="status"
        >
          {t('knowledgeCount', { count: documents?.length ?? 0 })}
        </p>
      )}
      <ul className="grid gap-2">
        {documents?.map((item) => {
          const english = language === 'en' ? englishKnowledgeEntry(item.id, item.verified_on) : undefined
          const title = english?.title ?? item.title
          const question = english?.question ?? item.question
          const answer = english?.answer ?? item.answer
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
          const categoryLabel = item.category && categories[item.category]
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
                        {categoryLabel ? t(categoryLabel) : item.category}
                      </Badge>
                    )}
                    <span className="block font-semibold">{title}</span>
                  </span>
                  <Icon
                    name="down"
                    className="motion-chevron text-muted-foreground group-open:rotate-180"
                  />
                </summary>
                <div className="max-w-prose space-y-3 px-4 pb-4 text-foreground wrap-anywhere sm:px-5 sm:pb-5">
                  {question && (
                    <p className="font-semibold">{question}</p>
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
                        {item.source_title ?? t('knowledgeSource')}{' '}
                        <Icon name="external" className="size-4" />
                      </a>
                    )}
                    {source && language === 'en' && (
                      <p className="text-muted-foreground">{t('universityLanguage', { ns: 'international' })}</p>
                    )}
                    {item.verified_on && (
                      <p className="text-muted-foreground tabular-nums">
                        {t('knowledgeVerified')}{' '}
                        <time dateTime={item.verified_on}>
                          {calendarDateLabel(item.verified_on, language)}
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

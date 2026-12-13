import { useLayoutEffect, useRef } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { routes } from '@/shared/config/routes'
import {
  internationalCategories,
  readInternationalCategory,
  type InternationalCategory,
} from '@/shared/lib/international-categories'
import { readInternationalTaskTemplate } from '@/shared/lib/international-task-template'
import { useLanguage } from '@/shared/i18n'
import { internationalGuides } from '@/shared/lib/international-guides'
import { InternationalDocuments } from '@/widgets/international-documents'
import { ButtonLink } from '@/shared/ui/button'
import { Icon, type IconName } from '@/shared/ui/icon'
import { LanguagePicker } from '@/shared/ui/language-picker'
import { Card } from '@/shared/ui/surfaces'

const icons = {
  registration: 'navigation',
  medical: 'documents',
  insurance: 'check',
  documents: 'documents',
  housing: 'home',
  adaptation: 'schedule',
  contacts: 'feedback',
} satisfies Record<InternationalCategory, IconName>

export default function InternationalPage() {
  const { t } = useTranslation(['international', 'common'])
  const { language, locale } = useLanguage()
  const { pathname } = useLocation()
  const { category: slug } = useParams()
  const embedded =
    pathname === routes.internationalApp ||
    pathname.startsWith(routes.internationalApp + '/')
  const base = embedded ? routes.internationalApp : routes.international
  const category = readInternationalCategory(slug)
  const heading = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => {
    if (!category) return
    const frame = requestAnimationFrame(() => heading.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [category])
  if (slug && !category) return <Navigate to={base} replace />

  const template = category
    ? readInternationalTaskTemplate(category)
    : undefined
  const guide = category ? internationalGuides[category] : undefined
  const content = guide?.[language]
  const Container = embedded ? 'section' : 'main'
  return (
    <Container
      className={
        embedded
          ? 'grid max-w-3xl gap-5'
          : 'mx-auto grid max-w-3xl gap-5 px-4 py-6'
      }
    >
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ButtonLink variant="ghost" replace={Boolean(category)} to={category ? base : routes.welcome}>
            <Icon name="left" /> {t('back', { ns: 'common' })}
          </ButtonLink>
          <LanguagePicker />
        </div>
      )}

      <div className="grid gap-2">
        <h1 ref={heading} tabIndex={-1} className="text-h1 font-semibold tracking-tight wrap-anywhere">
          {category ? t(category) : t('support', { ns: 'common' })}
        </h1>
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {category ? t(`${category}Description`) : t('intro')}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <ButtonLink
          variant="secondary"
          to={routes.assistant + (category ? '?topic=' + category : '')}
        >
          <Icon name="newChat" /> {t('askPoly')}
        </ButtonLink>
        {embedded && (
          <>
            <ButtonLink variant="outline" to={routes.tasks}>
              <Icon name="tasks" /> {t('studyPlan', { ns: 'common' })}
            </ButtonLink>
            <ButtonLink variant="ghost" to={routes.documents}>
              <Icon name="documents" /> {t('documents', { ns: 'common' })}
            </ButtonLink>
          </>
        )}
      </div>

      {category && guide && content ? (
        <Card className="grid gap-3 p-4">
          <p className="text-sm">{content.summary}</p>
          <h2 className="text-h3 font-semibold">{t('guideChecklist')}</h2>
          <ol className="grid list-decimal gap-2 pl-5 text-sm wrap-anywhere">
            {content.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div className="grid gap-1">
            <a
              className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent-foreground underline"
              href={guide.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t('official') + ' · ' + content.source}
            >
              {content.source} <Icon name="external" />
            </a>
            <p className="text-xs text-muted-foreground">
              {t('knowledgeVerified', { ns: 'common' })}{' '}
              <time dateTime={guide.verifiedOn}>
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: 'medium',
                  timeZone: 'UTC',
                }).format(new Date(guide.verifiedOn))}
              </time>
            </p>
          </div>
          <p className="text-sm text-muted-foreground">
            {t('universityLanguage')}
          </p>
          {category !== 'adaptation' && category !== 'contacts' && (
            <p className="text-sm text-muted-foreground">{t('sourceNotice')}</p>
          )}
          {embedded && template && (
            <div className="grid justify-items-start gap-2 border-t border-border pt-3">
              <p className="text-sm text-muted-foreground">
                {t('checklistHint')}
              </p>
              <ButtonLink
                variant="outline"
                to={routes.tasks + '?template=' + template}
                aria-label={t('createReminder') + ' · ' + t(category)}
              >
                <Icon name="tasks" /> {t('createReminder')}
              </ButtonLink>
              {category === 'documents' && (
                <ButtonLink
                  variant="ghost"
                  to={routes.tasks + '?template=document-renewal'}
                >
                  {t('renewal')}
                </ButtonLink>
              )}
            </div>
          )}
        </Card>
      ) : (
        <nav className="grid gap-2" aria-labelledby="international-topics">
          <h2 id="international-topics" className="text-h3 font-semibold">
            {t('topics')}
          </h2>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {internationalCategories.map((topic) => (
              <li key={topic} className="min-w-0">
                <Link
                  to={base + '/' + topic}
                  className="motion-item flex min-h-14 min-w-0 items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 hover:bg-muted active:bg-accent"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground">
                    <Icon name={icons[topic]} className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere">
                    {t(topic)}
                  </span>
                  <Icon name="right" className="size-4 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {embedded && (!category || category === 'documents') && (
        <InternationalDocuments />
      )}
    </Container>
  )
}

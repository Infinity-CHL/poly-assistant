import { Link, useLocation } from 'react-router'
import { LanguagePicker } from '@/shared/ui/language-picker'
import { routes } from '@/shared/config/routes'
import { useTranslation } from 'react-i18next'
import { Icon, type IconName } from '@/shared/ui/icon'
import { ButtonLink } from '@/shared/ui/button'
import { Card } from '@/shared/ui/surfaces'
import { internationalTaskTemplates } from '@/shared/lib/international-task-template'

const university = 'https://mospolytech.ru/postupayushchim/inostrannim-abiturientam/'
const handbook = 'https://freshmen.mospolytech.ru/'
const housingApplication = 'https://mospolytech.ru/obschejitiya/poryadok-oformleniya-dokumentov/'
const topics = [
  { title: 'contacts', description: 'contactsDescription', href: university },
  { title: 'handbook', description: 'adaptationDescription', href: handbook },
] as const
const topicIcons = { registration: 'documents', medical: 'check', documents: 'documents', housing: 'home' } satisfies Record<(typeof internationalTaskTemplates)[number], IconName>

export default function InternationalPage() {
  const { t } = useTranslation(['international', 'common'])
  const embedded = useLocation().pathname.replace(/\/+$/, '') === routes.internationalApp
  const Container = embedded ? 'section' : 'main'
  return (
    <Container className={embedded ? 'grid max-w-3xl gap-5' : 'mx-auto grid max-w-3xl gap-5 px-4 py-6'}>
      {!embedded && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link className="inline-flex min-h-11 items-center gap-2 text-accent-foreground" to={routes.welcome}>
            <Icon name="left" /> {t('back', { ns: 'common' })}
          </Link>
          <LanguagePicker />
        </div>
      )}
      <div className="grid gap-2">
        <h1 className="text-h1 font-semibold tracking-tight wrap-anywhere">{t('support', { ns: 'common' })}</h1>
        <p className="text-muted-foreground">{t('intro')}</p>
      </div>
      {embedded && (
        <section aria-labelledby="international-quick-links" className="grid gap-2">
          <h2 id="international-quick-links" className="text-h3 font-semibold">{t('quickLinks')}</h2>
          <div className="grid grid-cols-2 gap-2">
            <ButtonLink variant="secondary" className="min-w-0 rounded-xl px-2" to={routes.assistant}>
              <Icon name="newChat" /> {t('assistant', { ns: 'common' })}
            </ButtonLink>
            <ButtonLink variant="secondary" className="min-w-0 rounded-xl px-2" to={routes.documents}>
              <Icon name="documents" /> {t('documents', { ns: 'common' })}
            </ButtonLink>
          </div>
          <Card className="grid gap-2 p-3">
            <h3 className="font-semibold">{t('studentChecklist')}</h3>
            <p className="text-sm text-muted-foreground">{t('checklistHint')}</p>
            <ButtonLink variant="outline" className="w-fit" to={routes.tasks}>
              <Icon name="tasks" /> {t('taskMine', { ns: 'common' })}
            </ButtonLink>
          </Card>
        </section>
      )}
      <section aria-labelledby="international-topics" className="grid gap-3">
        <h2 id="international-topics" className="text-h3 font-semibold">{t('topics')}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          {internationalTaskTemplates.map((topic) => (
            <Card key={topic} className="grid content-start gap-2 p-4">
              <div className="flex min-w-0 items-center gap-2">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground"><Icon name={topicIcons[topic]} /></span>
                <h3 className="min-w-0 font-semibold wrap-anywhere">{t(topic)}</h3>
              </div>
              <p className="text-sm text-muted-foreground">{t(`${topic}Description`)}</p>
              <a className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-accent-foreground underline text-sm"
                href={topic === 'housing' ? housingApplication : university} target="_blank" rel="noopener noreferrer" aria-label={t('official') + ' · ' + t(topic)}>
                {t('official')} <Icon name="external" />
              </a>
              {embedded && <ButtonLink variant="outline" className="w-full" to={routes.tasks + '?template=' + topic} aria-label={t('createReminder') + ' · ' + t(topic)}>
                <Icon name="tasks" /> {t('createReminder')}
              </ButtonLink>}
            </Card>
          ))}
        </div>
        <p className="rounded-lg border border-border bg-surface p-3 text-xs text-muted-foreground">{t('sourceNotice')}</p>
      </section>
      <section aria-labelledby="international-resources" className="grid gap-3">
        <h2 id="international-resources" className="text-h3 font-semibold">{t('resources')}</h2>
        {topics.map(({ title, description, href }) => (
          <Card key={title} className="grid gap-2 p-4">
            <h3 className="font-semibold">{t(title)}</h3>
            <p className="text-sm text-muted-foreground">{t(description)}</p>
            <a className="inline-flex min-h-11 w-fit items-center gap-2 font-semibold text-accent-foreground underline text-sm" href={href} target="_blank" rel="noopener noreferrer" aria-label={t('official') + ' · ' + t(title)}>
              {t('official')} <Icon name="external" />
            </a>
          </Card>
        ))}
      </section>
      <p className="text-sm text-muted-foreground">{t('universityLanguage')}</p>
    </Container>
  )
}

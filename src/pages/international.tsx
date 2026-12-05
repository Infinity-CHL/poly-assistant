import { Link, useLocation } from 'react-router'
import { LanguagePicker } from '@/shared/ui/language-picker'
import { routes } from '@/shared/config/routes'
import { useTranslation } from 'react-i18next'
import { Icon } from '@/shared/ui/icon'
import { Card } from '@/shared/ui/surfaces'

const university =
  'https://mospolytech.ru/postupayushchim/inostrannim-abiturientam/'
const topics = [
  { title: 'contacts', description: 'contactsDescription', href: university },
  {
    title: 'handbook',
    description: 'handbookDescription',
    href: 'https://freshmen.mospolytech.ru/',
  },
  { title: 'questions', description: 'questionsDescription', href: university },
] as const

export default function InternationalPage() {
  const { t } = useTranslation(['international', 'common'])
  const embedded = useLocation().pathname === routes.internationalApp
  const Container = embedded ? 'section' : 'main'
  return (
    <Container className="mx-auto grid max-w-3xl gap-4 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          className="inline-flex min-h-11 items-center gap-2 text-accent-foreground"
          to={embedded ? routes.more : routes.welcome}
        >
          <Icon name="left" />
          {t('back', { ns: 'common' })}
        </Link>
        <LanguagePicker />
      </div>
      <h1 className="text-h2 font-semibold wrap-anywhere">
        {t('support', { ns: 'common' })}
      </h1>
      <p className="text-muted-foreground">{t('intro')}</p>
      {topics.map(({ title, description, href }) => (
        <Card key={title} className="min-w-0">
          <h2 className="text-h3 font-semibold">{t(title)}</h2>
          <p className="mt-1 text-muted-foreground">{t(description)}</p>
          <a
            className="mt-2 inline-flex min-h-11 items-center gap-2 font-semibold text-accent-foreground underline"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('official') + ' · ' + t(title)}
          >
            {t('official')} <Icon name="external" />
          </a>
        </Card>
      ))}
      <p className="text-sm text-muted-foreground">{t('universityLanguage')}</p>
    </Container>
  )
}

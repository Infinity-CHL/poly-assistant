import { i18n } from '@/shared/i18n'
import { useTranslation } from 'react-i18next'
import { LanguagePicker } from '@/shared/ui/language-picker'
import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import { InstallEntry } from '@/features/pwa-install'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import { useTheme } from '@/shared/theme/theme-context'
import { ButtonLink, IconButton } from '@/shared/ui/button'
import { Icon, type IconName } from '@/shared/ui/icon'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { Badge, Card } from '@/shared/ui/surfaces'

function welcomeFeatures() {
  return [
    {
      icon: 'schedule',
      title: i18n.t('schedule', { ns: 'welcome' }),
      body: i18n.t('scheduleDescription', { ns: 'welcome' }),
    },
    {
      icon: 'tasks',
      title: i18n.t('tasks', { ns: 'welcome' }),
      body: i18n.t('tasksDescription', { ns: 'welcome' }),
    },
    {
      icon: 'newChat',
      title: i18n.t('assistant', { ns: 'welcome' }),
      body: i18n.t('assistantDescription', { ns: 'welcome' }),
    },
    {
      icon: 'documents',
      title: i18n.t('university', { ns: 'welcome' }),
      body: i18n.t('universityDescription', { ns: 'welcome' }),
    },
    {
      icon: 'eye',
      title: i18n.t('a11y', { ns: 'welcome' }),
      body: i18n.t('a11yDescription', { ns: 'welcome' }),
    },
  ] as const satisfies readonly {
    icon: IconName
    title: string
    body: string
  }[]
}

const scheduleScreens = {
  light: new URL(
    '../../docs/screenshots/schedule-2.0/after/light/day.png',
    import.meta.url,
  ).href,
  dark: new URL(
    '../../docs/screenshots/schedule-2.0/after/dark/day.png',
    import.meta.url,
  ).href,
}
const chatScreens = {
  light: new URL(
    '../../docs/screenshots/chat-2.0/after/light.png',
    import.meta.url,
  ).href,
  dark: new URL(
    '../../docs/screenshots/chat-2.0/after/dark.png',
    import.meta.url,
  ).href,
}

const sectionLink =
  'inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold text-accent-foreground'

export default function WelcomePage() {
  const { t: localT } = useTranslation('welcome')
  const { t } = useTranslation()
  const { resolved, setMode } = useTheme()
  const dark = resolved === 'dark'
  const { hash } = useLocation()
  useEffect(() => {
    const anchors: Record<string, string> = {
      features: 'features', install: 'install', installation: 'install',
      questions: 'questions', faq: 'questions',
    }
    const id = anchors[hash.slice(1).toLowerCase()]
    if (!id) return
    const frame = requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView({ block: 'start' }),
    )
    return () => cancelAnimationFrame(frame)
  }, [hash])

  return (
    <div className="min-w-0 px-4 wrap-anywhere sm:px-7 lg:px-10">
      <a
        href="#welcome-main"
        className="sr-only focus:not-sr-only focus:inline-flex focus:min-h-11 focus:items-center"
      >
        {localT('skip')}
      </a>
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 py-4">
        <Link to={routes.welcome} className={sectionLink}>
          {brand.displayName}
        </Link>
        <nav
          className="order-last flex w-full flex-wrap gap-1 sm:order-none sm:w-auto"
          aria-label={localT('pageNav')}
        >
          <Link className={sectionLink} to="#features">
            {localT('features')}
          </Link>
          <Link className={sectionLink} to="#install">
            {localT('install')}
          </Link>
          <Link className={sectionLink} to="#questions">
            {localT('questions')}
          </Link>
        </nav>
        <div className="flex flex-wrap items-center gap-1">
          <LanguagePicker />
          <IconButton
            aria-label={dark ? localT('lightMode') : localT('darkMode')}
            onClick={() => setMode(dark ? 'light' : 'dark')}
          >
            <Icon name={dark ? 'sun' : 'moon'} />
          </IconButton>
          <ButtonLink to={routes.login} variant="outline">
            {localT('signIn')}
          </ButtonLink>
        </div>
      </header>

      <main
        id="welcome-main"
        tabIndex={-1}
        className="mx-auto grid min-w-0 max-w-6xl grid-cols-1 gap-10 pb-10 sm:gap-14"
      >
        <section
          className="motion-reveal grid min-w-0 grid-cols-1 items-center gap-5 rounded-xl bg-assistant-surface px-5 py-5 sm:px-9 sm:py-9 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
          aria-labelledby="welcome-heading"
        >
          <div className="min-w-0 space-y-3">
            <Badge tone="brand">Beta</Badge>
            <h1
              id="welcome-heading"
              className="max-w-[22ch] text-h1 font-semibold wrap-anywhere"
            >
              {localT('headline')}
            </h1>
            <p className="max-w-[44ch] text-foreground">{localT('intro')}</p>
            <ButtonLink to={routes.register}>
              {localT('register')}
              <Icon name="arrow" />
            </ButtonLink>
          </div>
          <div className="grid min-w-0 justify-items-center rounded-xl bg-surface px-2 py-2 sm:py-5">
            <PolyPersona size={204} star motion="calm" className="max-w-full" />
          </div>
        </section>

        <section
          id="features"
          className="min-w-0 scroll-mt-4 space-y-4"
          aria-labelledby="features-heading"
        >
          <h2
            id="features-heading"
            className="text-h2 font-semibold wrap-anywhere"
          >
            {localT('features')}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {welcomeFeatures().map(({ icon, title, body }) => (
              <li key={title}>
                <Card className="h-full">
                  <span className="mb-2 inline-grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground">
                    <Icon name={icon} variant="bold-duotone" />
                  </span>
                  <h3 className="text-h3 font-semibold wrap-anywhere">
                    {title}
                  </h3>
                  <p className="mt-1 text-sm text-muted-foreground">{body}</p>
                </Card>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="preview-heading" className="space-y-4">
          <h2
            id="preview-heading"
            className="text-h2 font-semibold wrap-anywhere"
          >
            {localT('mobile')}
          </h2>
          <div className="grid min-w-0 grid-cols-1 justify-items-center gap-4 sm:grid-cols-2">
            {[
              {
                title: localT('day'),
                asset: scheduleScreens[resolved],
                width: 358,
                height: 575,
              },
              {
                title: localT('tableAnswer'),
                asset: chatScreens[resolved],
                width: 390,
                height: 900,
              },
            ].map(({ title, asset, width, height }) => (
              <figure
                key={title}
                className="grid w-full min-w-0 max-w-[25rem] grid-cols-1 content-start gap-2"
              >
                <img
                  src={asset}
                  width={width}
                  height={height}
                  loading="lazy"
                  alt={t('welcomeDemoAlt', { title, ns: 'common' })}
                  className="w-full rounded-xl border border-border object-contain"
                />
                <figcaption className="text-sm text-muted-foreground">
                  {t('welcomeDemoCaption', { title, ns: 'common' })}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        <section
          id="install"
          className="scroll-mt-4"
          aria-labelledby="install-heading"
        >
          <Card className="flex flex-wrap items-center justify-between gap-3 bg-assistant-surface">
            <div className="min-w-0">
              <h2
                id="install-heading"
                className="text-h2 font-semibold wrap-anywhere"
              >
                {localT('installHeading')}
              </h2>
              <p className="mt-1 text-sm text-foreground">
                {localT('installDescription')}
              </p>
            </div>
            <InstallEntry placement="settings" />
          </Card>
        </section>

        <section
          id="questions"
          aria-labelledby="questions-heading"
          className="scroll-mt-4 space-y-3"
        >
          <h2
            id="questions-heading"
            className="text-h2 font-semibold wrap-anywhere"
          >
            {localT('faq')}
          </h2>
          {[
            [localT('accessQ'), localT('accessA')],
            [localT('scheduleQ'), localT('scheduleA')],
            [localT('offlineQ'), localT('offlineA')],
          ].map(([question, answer]) => (
            <details
              key={question}
              className="motion-disclosure rounded-xl border border-border bg-surface p-3"
            >
              <summary className="min-h-11 cursor-pointer content-center rounded-md font-semibold">
                {question}
              </summary>
              <p className="py-2 text-sm text-muted-foreground">{answer}</p>
            </details>
          ))}
        </section>

        <section
          id="privacy"
          aria-labelledby="privacy-heading"
          className="scroll-mt-4 space-y-2"
        >
          <h2
            id="privacy-heading"
            className="text-h2 font-semibold wrap-anywhere"
          >
            {localT('privacy')}
          </h2>
          <p>{localT('privacyA')}</p>
          <p className="text-sm text-muted-foreground">{localT('privacyB')}</p>
        </section>
      </main>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p className="text-sm text-muted-foreground">
          {localT('studentProject')}
        </p>
        <Link className={sectionLink} to={routes.international}>
          {t('support')}
        </Link>
        <a
          className={sectionLink}
          href="mailto:javohir.dev.19@gmail.com?subject=Poly%20Assistant"
        >
          {localT('feedback')}
        </a>
      </footer>
    </div>
  )
}

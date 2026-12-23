import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import { SignInMethods, useAuth } from '@/features/auth'
import { ProductFeedbackForm } from '@/features/product-feedback'
import { PushSettings } from '@/features/push-settings'
import { useLayoutEffect, useRef, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { AccessibilitySettings } from '@/widgets/accessibility-settings'
import { PreferenceToggle } from '@/shared/ui/preference-toggle'
import { ReleaseHistory } from '@/widgets/release-updates'
import { InstallEntry } from '@/features/pwa-install'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import { useTheme } from '@/shared/theme/theme-context'
import { Icon } from '@/shared/ui/icon'
import { Button } from '@/shared/ui/button'
import { Badge, Card } from '@/shared/ui/surfaces'
import { ThemeSwitcher } from '@/shared/ui/theme-switcher'

import { SettingsGroup, SettingsRow } from '@/shared/ui/settings-menu'
import { AccountSignOut } from '@/widgets/account-sign-out'
import { SpeechSettings } from '@/widgets/speech-settings'

const feedbackEmail = 'javohir.dev.19@gmail.com'
const feedbackTopics = [
  'feedbackBug',
  'feedbackIdea',
  'feedbackReview',
  'feedbackAds',
  'feedbackBusiness',
] as const

const team = [
  ['Миржалилов Жавохир', 'settingsRoleArchitecture'],
  ['Максим Василенко', 'settingsRoleDocs'],
  ['Михаил Малов', null, 'API'],
  ['Егор Веретенников', 'settingsRoleLayout'],
  ['Захар Леонов', 'settingsRoleAssistant'],
  ['Григорий Корчашкин', 'settingsRoleDatabase'],
  ['Субурова Эрика', null, 'UX/UI'],
  ['Романосов Александр', 'settingsRoleKnowledge'],
  ['Мирный Андрей', null, 'Supabase'],
] as const

function FeedbackSection() {
  const { t } = useTranslation()
  const [copyStatus, setCopyStatus] = useState('')

  async function copyAddress() {
    setCopyStatus('')
    try {
      await navigator.clipboard.writeText(feedbackEmail)
      setCopyStatus('copied')
    } catch {
      setCopyStatus(
        'failed',
      )
    }
  }

  return (
    <div className="space-y-3">
      <ul className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {feedbackTopics.map((label) => (
          <li key={label}>
            <a
              href={
                'mailto:' +
                feedbackEmail +
                '?subject=' +
                encodeURIComponent(brand.displayName + ': ' + t(label))
              }
              className="inline-flex min-h-11 items-center font-medium text-accent-foreground underline underline-offset-4"
            >
              {t(label)}
            </a>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <span className="wrap-anywhere text-muted-foreground">
          {feedbackEmail}
        </span>
        <Button variant="outline" onClick={() => void copyAddress()}>
          <Icon name="copy" className="size-4" /> {t('settingsCopyAddress')}
        </Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {copyStatus === 'copied' ? t('settingsAddressCopied') : copyStatus === 'failed' ? t('settingsAddressCopyFailed') : ''}
      </p>
    </div>
  )
}

const sectionTitles = {
  appearance: 'settingsAppearance',
  accessibility: 'settingsAccessibility',
  'voice-input': 'settingsVoiceInput',
  speech: 'settingsSpeech',
  notifications: 'settingsNotifications',
  installation: 'settingsInstallation',
  privacy: 'settingsPrivacy',
  account: 'settingsAccount',
  'sign-in-methods': 'settingsSignInMethods',
  feedback: 'settingsFeedback',
  about: 'settingsAbout',
} as const

const themeNames = {
  light: 'themeLight',
  dark: 'themeDark',
  system: 'themeSystem',
} as const
export default function SettingsPage() {
  const { t } = useTranslation()
  const { language } = useLanguage()
  const enabled = (value: boolean) => t(value ? 'settingsEnabled' : 'settingsDisabled')
  const { user } = useAuth()
  const owner = user?.id
  const guest = user?.is_anonymous === true
  const { preferences, mode, setPreferences } = useTheme()
  const { hash, key } = useLocation()
  const section = hash.slice(1) as keyof typeof sectionTitles
  const heading = useRef<HTMLHeadingElement>(null)
  const overview = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const target = heading.current ?? overview.current
    target?.scrollIntoView({ block: 'start', inline: 'nearest' })
    target?.focus({ preventScroll: true })
  }, [hash, key])

  if (guest && section === 'sign-in-methods') return <Navigate to="#account" replace />
  if (hash === '#updates') return <Navigate to="#about" replace />

  if (Object.hasOwn(sectionTitles, section)) {
    const content = {
      appearance: (
        <Card>
          <ThemeSwitcher />
          <div className="mt-4 border-t border-border pt-3">
            <PreferenceToggle
              title="Poly Winter"
              description={
                language === 'en'
                  ? 'Seasonal decorations from December 1 to January 8. Respects reduced motion.'
                  : 'Зимнее оформление с 1 декабря по 8 января. Учитывает настройку уменьшения анимации.'
              }
              checked={preferences.winter}
              onChange={(winter) => setPreferences({ winter })}
            />
          </div>
        </Card>
      ),
      accessibility: <AccessibilitySettings />,
      'voice-input': (
        <Card>
          <PreferenceToggle
            title={t('settingsVoiceInput')}
            description={t('settingsVoiceHint')}
            checked={preferences.voice}
            onChange={(voice) => setPreferences({ voice })}
          />
        </Card>
      ),
      speech: (
        <Card>
          <SpeechSettings />
        </Card>
      ),
      notifications: (
        <Card>
          <PreferenceToggle
            title={t('settingsBadgeCounter')}
            description={t('settingsBadgeHint')}
            checked={preferences.notificationBadge}
            onChange={(notificationBadge) =>
              setPreferences({ notificationBadge })
            }
          />
          {!guest && import.meta.env.VITE_WEB_PUSH_ENABLED === 'true' && owner && (
            <PushSettings key={owner} owner={owner} />
          )}
        </Card>
      ),
      installation: (
        <Card>
          <InstallEntry placement="settings" />
        </Card>
      ),
      privacy: (
        <Card>
          <div className="space-y-2 pb-3 text-muted-foreground">
            <p>{t('settingsPrivacyData')}</p>
            <p>{t('settingsPrivacyVoice')}</p>
            {import.meta.env.VITE_PRODUCT_MEASUREMENT_ENABLED === 'true' && (
              <p>{t('settingsPrivacyMetrics')}</p>
            )}
            {import.meta.env.VITE_PRODUCT_FEEDBACK_ENABLED === 'true' && (
              <p>{t('settingsPrivacyFeedback')}</p>
            )}
            <p>{t('settingsPrivacyPreferences')}</p>
          </div>
        </Card>
      ),
      account: (
        <div className="grid gap-3">
          {user?.email && <Card><p className="text-sm font-medium">Email</p><p className="wrap-anywhere">{user.email}</p></Card>}
          {guest ? <AccountSignOut registration /> : <SettingsGroup title={t('settingsProfile')}>
            <SettingsRow
              to={routes.profile}
              title={t('settingsEditProfile')}
              icon="profile"
              value={t('settingsProfileHint')}
            />
          </SettingsGroup>}
          {!guest && <SettingsGroup title={t('settingsAccountLabel')}>
            <SettingsRow to="#sign-in-methods" title={t('settingsSignInMethods')} icon="profile" />
          </SettingsGroup>}
          <AccountSignOut />
        </div>
      ),
      'sign-in-methods': <SignInMethods key={owner} />,
      feedback: (
        <Card>
          {import.meta.env.VITE_PRODUCT_FEEDBACK_ENABLED === 'true' &&
            !guest && owner && <ProductFeedbackForm key={owner} />}
          <FeedbackSection />
        </Card>
      ),
      about: (
        <>
        <Card>
          <div className="space-y-3 pb-2 text-muted-foreground">
            <p>
              <span className="inline-flex flex-wrap items-center gap-2">
                <strong className="text-foreground">
                  {brand.displayName} · {brand.fullName}
                </strong>
                <Badge tone="brand">Beta</Badge>
              </span>
            </p>
            <p>{t('settingsBetaNotice')}</p>
            <p>{t('settingsAboutDescription')}</p>
            <div className="flex flex-wrap gap-x-4">
              <a
                href="https://github.com/Infinity-CHL/poly-assistant"
                className="inline-flex min-h-11 items-center gap-1 font-medium text-accent-foreground underline underline-offset-4"
              >
                {t('settingsRepository')}{' '}
                <Icon name="external" className="size-4" />
              </a>
              <a
                href="/licenses/third-party.txt"
                className="inline-flex min-h-11 items-center font-medium text-accent-foreground underline underline-offset-4"
              >
                {t('settingsLicenses')}
              </a>
            </div>
            <h3 className="font-semibold text-foreground">{t('settingsTeam')}</h3>
            <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {team.map(([name, role, technical]) => (
                <div key={name}>
                  <dt className="font-medium text-foreground">{name}</dt>
                  <dd>{role ? t(role) : technical}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Card>
        <Card><ReleaseHistory /></Card>
        </>
      ),
    }
    return (
      <section
        id={section}
        key={section}
        className="motion-reveal mx-auto grid max-w-2xl min-w-0 gap-4 wrap-anywhere"
        aria-labelledby="settings-heading"
      >
        <h2
          id="settings-heading"
          className="text-h2 font-semibold"
          ref={heading}
          tabIndex={-1}
        >
          {t(sectionTitles[section])}
        </h2>
        {content[section]}
      </section>
    )
  }

  return (
    <div
      ref={overview}
      tabIndex={-1}
      className="mx-auto grid max-w-4xl min-w-0 gap-5 lg:grid-cols-2 lg:items-start"
    >
      <SettingsGroup title={t('settingsInterface')}>
        <SettingsRow
          to="#appearance"
          title={t('language')}
          icon="settings"
          value="Русский / English (Beta)"
        />
        <SettingsRow
          to="#appearance"
          title={t(sectionTitles.appearance)}
          icon="sun"
          value={t(themeNames[mode])}
        />
        <SettingsRow
          to="#accessibility"
          title={t(sectionTitles.accessibility)}
          icon="monitor"
          value={t('settingsTextScale', { scale: preferences.textScale })}
        />
      </SettingsGroup>
      <SettingsGroup title={t('settingsAssistant')}>
        <SettingsRow
          to="#voice-input"
          title={t(sectionTitles['voice-input'])}
          icon="microphone"
          value={enabled(preferences.voice)}
        />
        <SettingsRow
          to="#speech"
          title={t(sectionTitles.speech)}
          icon="feedback"
          value={
            String(preferences.speechRate).replace('.', ',') +
            '× · ' + t(preferences.autoSpeak ? 'settingsAutoOn' : 'settingsAutoOff')
          }
        />
      </SettingsGroup>
      <SettingsGroup title={t('settingsApp')}>
        <SettingsRow
          to="#notifications"
          title={t('settingsNotificationsLabel')}
          icon="notifications"
          value={
            preferences.notificationBadge
              ? t('settingsCounterOn')
              : t('settingsCounterOff')
          }
        />
        <SettingsRow
          to="#installation"
          title={t(sectionTitles.installation)}
          icon="monitor"
        />
        <SettingsRow
          to="#about"
          title={t('settingsUpdates')}
          icon="history"
        />
        <SettingsRow to="#privacy" title={t(sectionTitles.privacy)} icon="info" />
      </SettingsGroup>
      <SettingsGroup title={t('settingsAccountLabel')}>
        <SettingsRow
          to="#account"
          title={t(sectionTitles.account)}
          icon="profile"
          value={t('settingsProfileExit')}
        />
      </SettingsGroup>
    </div>
  )
}

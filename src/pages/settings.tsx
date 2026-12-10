import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/shared/i18n'
import { LanguagePicker } from '@/shared/ui/language-picker'
import { useAuth } from '@/features/auth'
import { ProductFeedbackForm } from '@/features/product-feedback'
import { PushSettings } from '@/features/push-settings'
import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { AccessibilitySettings } from '@/widgets/accessibility-settings'
import { PreferenceToggle } from '@/shared/ui/preference-toggle'
import { ReleaseHistory } from '@/widgets/release-updates'
import { version } from '../../package.json'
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
  ['Сообщить об ошибке', 'Поли: сообщение об ошибке'],
  ['Предложить идею', 'Поли: идея для приложения'],
  ['Оставить отзыв', 'Поли: отзыв'],
  ['Рекламное сотрудничество', 'Поли: рекламное сотрудничество'],
  ['Коммерческие предложения', 'Поли: коммерческое предложение'],
] as const

const team = [
  ['Миржалилов Жавохир', 'Архитектура и разработка SPA'],
  ['Максим Василенко', 'Документация'],
  ['Михаил Малов', 'API'],
  ['Егор Веретенников', 'Вёрстка'],
  ['Захар Леонов', 'Сценарии ассистента'],
  ['Григорий Корчашкин', 'База данных'],
  ['Субурова Эрика', 'UX/UI'],
  ['Романосов Александр', 'База знаний'],
  ['Мирный Андрей', 'Supabase'],
]

function FeedbackSection() {
  const [copyStatus, setCopyStatus] = useState('')

  async function copyAddress() {
    setCopyStatus('')
    try {
      await navigator.clipboard.writeText(feedbackEmail)
      setCopyStatus('Адрес скопирован.')
    } catch {
      setCopyStatus(
        'Не удалось скопировать адрес. Его можно выделить и скопировать вручную.',
      )
    }
  }

  return (
    <div className="space-y-3">
      <ul className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {feedbackTopics.map(([label, subject]) => (
          <li key={label}>
            <a
              href={
                'mailto:' +
                feedbackEmail +
                '?subject=' +
                encodeURIComponent(subject)
              }
              className="inline-flex min-h-11 items-center font-medium text-accent-foreground underline underline-offset-4"
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <span className="wrap-anywhere text-muted-foreground">
          {feedbackEmail}
        </span>
        <Button variant="outline" onClick={() => void copyAddress()}>
          <Icon name="copy" className="size-4" /> Скопировать адрес
        </Button>
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">
        {copyStatus}
      </p>
    </div>
  )
}

const sectionTitles = {
  appearance: 'Оформление',
  accessibility: 'Специальные возможности',
  'voice-input': 'Голосовой ввод',
  speech: 'Голос и озвучивание',
  notifications: 'Настройки уведомлений',
  installation: 'Установка приложения',
  updates: 'История обновлений',
  privacy: 'Конфиденциальность',
  account: 'Управление аккаунтом',
  feedback: 'Помощь и обратная связь',
  about: 'О Поли',
} as const

const themeNames = {
  light: 'themeLight',
  dark: 'themeDark',
  system: 'themeSystem',
} as const
const enabled = (value: boolean) => (value ? 'Включено' : 'Выключено')
export default function SettingsPage() {
  const { t } = useTranslation()
  const { language } = useLanguage()
  const owner = useAuth().user?.id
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
          <div className="mt-4 grid gap-2">
            <h2 className="font-semibold">{t('language')}</h2>
            <p className="text-sm text-muted-foreground">
              {t('languageDescription')}
            </p>
            <LanguagePicker />
          </div>
        </Card>
      ),
      accessibility: <AccessibilitySettings />,
      'voice-input': (
        <Card>
          <PreferenceToggle
            title="Голосовой ввод"
            description="Кнопки микрофона в чате и на главной, если браузер поддерживает распознавание речи."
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
            title="Счётчик в шапке"
            description="Число непрочитанных рядом с колокольчиком."
            checked={preferences.notificationBadge}
            onChange={(notificationBadge) =>
              setPreferences({ notificationBadge })
            }
          />
          {import.meta.env.VITE_WEB_PUSH_ENABLED === 'true' && owner && (
            <PushSettings key={owner} owner={owner} />
          )}
        </Card>
      ),
      installation: (
        <Card>
          <InstallEntry placement="settings" />
        </Card>
      ),
      updates: (
        <Card>
          <ReleaseHistory />
        </Card>
      ),
      privacy: (
        <Card>
          <div className="space-y-2 pb-3 text-muted-foreground">
            <p>
              Аккаунт, профиль, личные задачи и история диалогов хранятся в
              Supabase. История доступна в твоём аккаунте. Диалоги можно удалять
              из истории чата.
            </p>
            <p>
              Для ответа сервер Поли передаёт GigaChat текст вопроса и
              ограниченный контекст. Голосовой ввод использует распознавание
              речи браузера, который может обращаться к своему сервису. Поли не
              записывает аудиофайлы и не отправляет звук в GigaChat или
              Supabase.
            </p>
            {import.meta.env.VITE_PRODUCT_MEASUREMENT_ENABLED === 'true' && (
              <p>
                Статистика учитывает открытые разделы и длительность запросов
                чата в обобщённом виде. Содержимое сообщений в неё не входит.
              </p>
            )}
            {import.meta.env.VITE_PRODUCT_FEEDBACK_ENABLED === 'true' && (
              <p>
                Отправленный отзыв видит команда проекта. Комментарий и оценка
                не публикуются автоматически.
              </p>
            )}
            <p>
              Озвучивание использует выбранный локальный русский голос
              устройства. Параметры оформления, воспроизведения и кнопок
              хранятся в этом браузере. Это справка о работе приложения.
            </p>
          </div>
        </Card>
      ),
      account: (
        <div className="grid gap-3">
          <SettingsGroup title="Профиль">
            <SettingsRow
              to={routes.profile}
              title="Редактировать профиль"
              icon="profile"
              value="Имя, аватар и учебная группа"
            />
          </SettingsGroup>
          <AccountSignOut />
        </div>
      ),
      feedback: (
        <Card>
          {import.meta.env.VITE_PRODUCT_FEEDBACK_ENABLED === 'true' &&
            owner && <ProductFeedbackForm key={owner} />}
          <FeedbackSection />
        </Card>
      ),
      about: (
        <Card>
          <div className="space-y-3 pb-2 text-muted-foreground">
            <p>
              <span className="inline-flex flex-wrap items-center gap-2">
                <strong className="text-foreground">
                  {brand.displayName} · {brand.fullName}
                </strong>
                <Badge tone="brand">Beta</Badge>
              </span>
              <br />
              Версия {version}
            </p>
            <p>{brand.betaNotice}</p>
            <p>
              Учебный проект Московского Политеха. Поли помогает студентам
              следить за расписанием и задачами, находить корпуса и получать
              справочную информацию.
            </p>
            <div className="flex flex-wrap gap-x-4">
              <a
                href="https://github.com/Infinity-CHL/poly-assistant"
                className="inline-flex min-h-11 items-center gap-1 font-medium text-accent-foreground underline underline-offset-4"
              >
                Репозиторий на GitHub{' '}
                <Icon name="external" className="size-4" />
              </a>
              <a
                href="/licenses/third-party.txt"
                className="inline-flex min-h-11 items-center font-medium text-accent-foreground underline underline-offset-4"
              >
                Лицензии оформления
              </a>
            </div>
            <h3 className="font-semibold text-foreground">Команда проекта</h3>
            <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {team.map(([name, role]) => (
                <div key={name}>
                  <dt className="font-medium text-foreground">{name}</dt>
                  <dd>{role}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Card>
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
          {sectionTitles[section]}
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
      <SettingsGroup title="Интерфейс">
        <SettingsRow
          to="#appearance"
          title={t('language')}
          icon="settings"
          value="Русский / English (Beta)"
        />
        <SettingsRow
          to="#appearance"
          title={sectionTitles.appearance}
          icon="sun"
          value={t(themeNames[mode])}
        />
        <SettingsRow
          to="#accessibility"
          title={sectionTitles.accessibility}
          icon="monitor"
          value={'Текст ' + preferences.textScale + '%'}
        />
      </SettingsGroup>
      <SettingsGroup title="Ассистент">
        <SettingsRow
          to="#voice-input"
          title={sectionTitles['voice-input']}
          icon="microphone"
          value={enabled(preferences.voice)}
        />
        <SettingsRow
          to="#speech"
          title={sectionTitles.speech}
          icon="feedback"
          value={
            String(preferences.speechRate).replace('.', ',') +
            '× · Авточтение ' +
            (preferences.autoSpeak ? 'вкл.' : 'выкл.')
          }
        />
      </SettingsGroup>
      <SettingsGroup title="Приложение">
        <SettingsRow
          to="#notifications"
          title="Уведомления"
          icon="notifications"
          value={
            preferences.notificationBadge
              ? 'Счётчик включён'
              : 'Счётчик выключен'
          }
        />
        <SettingsRow
          to="#installation"
          title={sectionTitles.installation}
          icon="monitor"
        />
        <SettingsRow
          to="#updates"
          title={sectionTitles.updates}
          icon="history"
          value={'Версия ' + version}
        />
        <SettingsRow to="#privacy" title={sectionTitles.privacy} icon="info" />
      </SettingsGroup>
      <SettingsGroup title="Аккаунт">
        <SettingsRow
          to="#account"
          title={sectionTitles.account}
          icon="profile"
          value="Профиль и выход"
        />
      </SettingsGroup>
    </div>
  )
}

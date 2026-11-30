import { useId, useLayoutEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { ReleaseHistory } from '@/widgets/release-updates'
import { version } from '../../package.json'
import { InstallEntry } from '@/features/pwa-install'
import { brand } from '@/shared/config/brand'
import { settingsSections } from '@/shared/config/routes'
import { useTheme } from '@/shared/theme/theme-context'
import { Icon } from '@/shared/ui/icon'
import { Button } from '@/shared/ui/button'
import { Badge, Card } from '@/shared/ui/surfaces'
import { ThemeSwitcher } from '@/shared/ui/theme-switcher'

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

function Preference({
  title,
  description,
  checked,
  onChange,
}: {
  title: string
  description: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  const descriptionId = useId()
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 py-2">
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{title}</span>
        <span
          id={descriptionId}
          className="block text-sm text-muted-foreground"
        >
          {description}
        </span>
      </span>
      <input
        type="checkbox"
        aria-label={title}
        aria-describedby={descriptionId}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
      />
    </label>
  )
}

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
    <details
      id={settingsSections.feedback}
      className="motion-disclosure scroll-mt-2"
    >
      <summary className="cursor-pointer py-3 font-semibold">
        Обратная связь и сотрудничество
      </summary>
      <div className="space-y-2 pb-3">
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
    </details>
  )
}

export default function SettingsPage() {
  const { preferences, prefersReduced, setPreference } = useTheme()
  const { hash, key } = useLocation()
  useLayoutEffect(() => {
    const section = Object.values(settingsSections).find(
      (id) => '#' + id === hash,
    )
    if (!section) return
    const target = document.getElementById(section)
    if (!target) return
    const isDetails = target instanceof HTMLDetailsElement
    if (isDetails) target.open = true
    target.scrollIntoView({ block: 'start', inline: 'nearest' })
    const focusTarget = isDetails ? target.querySelector('summary') : target
    focusTarget?.focus({ preventScroll: true })
  }, [hash, key])

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid gap-4">
        <Card>
          <h2 className="mb-3 text-h3 font-semibold">Персонализация</h2>
          <ThemeSwitcher />
          <div className="mt-3 divide-y divide-border">
            <Preference
              title="Декоративные анимации"
              description={
                prefersReduced
                  ? 'Сейчас система ограничивает движение.'
                  : 'Переходы интерфейса и анимация Поли.'
              }
              checked={preferences.motion}
              onChange={(value) => setPreference('motion', value)}
            />
            <Preference
              title="Голосовой ввод"
              description="Кнопки микрофона в чате и на главной, если браузер поддерживает распознавание речи."
              checked={preferences.voice}
              onChange={(value) => setPreference('voice', value)}
            />
          </div>
        </Card>
        <Card>
          <h2 className="text-h3 font-semibold">Уведомления</h2>
          <Preference
            title="Счётчик в шапке"
            description="Число непрочитанных рядом с колокольчиком. Уведомления по-прежнему доступны в приложении."
            checked={preferences.notificationBadge}
            onChange={(value) => setPreference('notificationBadge', value)}
          />
        </Card>
      </div>
      <Card>
        <h2 className="mb-2 text-h3 font-semibold">Приложение</h2>
        <div className="divide-y divide-border text-sm">
          <div
            id={settingsSections.install}
            tabIndex={-1}
            className="scroll-mt-2"
          >
            <InstallEntry placement="settings" />
          </div>
          <details
            id={settingsSections.privacy}
            className="motion-disclosure scroll-mt-2"
          >
            <summary className="cursor-pointer py-3 font-semibold">
              Конфиденциальность
            </summary>
            <div className="space-y-2 pb-3 text-muted-foreground">
              <p>
                Аккаунт, профиль, личные задачи и история диалогов хранятся в
                Supabase. История доступна в твоём аккаунте. Диалоги можно
                удалять из истории чата.
              </p>
              <p>
                Для ответа сервер Поли передаёт GigaChat текст вопроса и
                ограниченный контекст. Голосовой ввод использует распознавание
                речи браузера, который может обращаться к своему сервису. Поли
                не записывает аудиофайлы и не отправляет звук в GigaChat или
                Supabase.
              </p>
              <p>
                Параметры оформления и кнопок хранятся в этом браузере. Это
                справка о работе приложения.
              </p>
            </div>
          </details>
          <FeedbackSection />
          <details className="motion-disclosure">
            <summary className="cursor-pointer py-3 font-semibold">История обновлений</summary>
            <ReleaseHistory />
          </details>
          <details
            id={settingsSections.about}
            className="motion-disclosure scroll-mt-2"
          >
            <summary className="cursor-pointer py-3 font-semibold">
              О приложении
            </summary>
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
          </details>
        </div>
      </Card>
    </div>
  )
}

import { useId } from 'react'
import { version } from '../../package.json'
import { InstallEntry } from '@/features/pwa-install'
import { brand } from '@/shared/config/brand'
import { useTheme } from '@/shared/theme/theme-context'
import { Icon } from '@/shared/ui/icon'
import { Card } from '@/shared/ui/surfaces'
import { ThemeSwitcher } from '@/shared/ui/theme-switcher'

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

export default function SettingsPage() {
  const { preferences, prefersReduced, setPreference } = useTheme()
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
          <InstallEntry placement="settings" />
          <details className="motion-disclosure">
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
          <section className="space-y-1 py-3">
            <h3 className="font-semibold">Обратная связь</h3>
            <p className="text-muted-foreground">
              Канал обратной связи пока не указан.
            </p>
          </section>
          <details className="motion-disclosure">
            <summary className="cursor-pointer py-3 font-semibold">
              О приложении
            </summary>
            <div className="space-y-3 pb-2 text-muted-foreground">
              <p>
                <strong className="text-foreground">
                  {brand.displayName} · {brand.fullName}
                </strong>
                <br />
                Версия {version}
              </p>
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

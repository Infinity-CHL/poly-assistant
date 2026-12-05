import { Link } from 'react-router'
import { InstallEntry } from '@/features/pwa-install'
import { brand } from '@/shared/config/brand'
import { routes } from '@/shared/config/routes'
import { useTheme } from '@/shared/theme/theme-context'
import { ButtonLink, IconButton } from '@/shared/ui/button'
import { Icon, type IconName } from '@/shared/ui/icon'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { Badge, Card } from '@/shared/ui/surfaces'

const features = [
  {
    icon: 'schedule',
    title: 'Расписание',
    body: 'Пары на день и неделю, экзамены и учебные окна. Видно, когда проверяли данные и где посмотреть официальный источник.',
  },
  {
    icon: 'tasks',
    title: 'Учебные задачи',
    body: 'Дедлайны, приоритеты, напоминания внутри приложения и быстрый поиск по личному плану.',
  },
  {
    icon: 'newChat',
    title: 'ИИ-ассистент',
    body: 'Уточняющие вопросы по расписанию и справкам, карточки с источниками. Доступ к чату включён для разрешённого аккаунта.',
  },
  {
    icon: 'documents',
    title: 'Документы и кампусы',
    body: 'Инструкции по справкам, официальные ссылки и маршруты до учебных корпусов.',
  },
  {
    icon: 'eye',
    title: 'Специальные возможности',
    body: 'Масштаб текста до 200%, повышенный контраст, уменьшение движения и системное озвучивание ответов.',
  },
] as const satisfies readonly { icon: IconName; title: string; body: string }[]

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
  const { resolved, setMode } = useTheme()
  const dark = resolved === 'dark'

  return (
    <div className="min-w-0 px-4 wrap-anywhere sm:px-7 lg:px-10">
      <a
        href="#welcome-main"
        className="sr-only focus:not-sr-only focus:inline-flex focus:min-h-11 focus:items-center"
      >
        Перейти к содержимому
      </a>
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 py-4">
        <Link to={routes.welcome} className={sectionLink}>
          {brand.displayName}
        </Link>
        <nav
          className="order-last flex w-full flex-wrap gap-1 sm:order-none sm:w-auto"
          aria-label="На странице"
        >
          <a className={sectionLink} href="#features">
            Возможности
          </a>
          <a className={sectionLink} href="#install">
            Установка
          </a>
          <a className={sectionLink} href="#questions">
            Вопросы
          </a>
        </nav>
        <div className="flex items-center gap-1">
          <IconButton
            aria-label={dark ? 'Включить светлую тему' : 'Включить тёмную тему'}
            onClick={() => setMode(dark ? 'light' : 'dark')}
          >
            <Icon name={dark ? 'sun' : 'moon'} />
          </IconButton>
          <ButtonLink to={routes.login} variant="outline">
            Войти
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
              Поли — помощник студента Московского Политеха
            </h1>
            <p className="max-w-[44ch] text-foreground">
              Проверяй расписание, планируй дедлайны и находи информацию об
              учёбе в одном приложении.
            </p>
            <ButtonLink to={routes.register}>
              Создать аккаунт <Icon name="arrow" />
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
            Возможности
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon, title, body }) => (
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
            Поли на смартфоне
          </h2>
          <div className="grid min-w-0 grid-cols-1 justify-items-center gap-4 sm:grid-cols-2">
            {[
              {
                title: 'Расписание на день',
                asset: scheduleScreens[resolved],
                width: 358,
                height: 575,
              },
              {
                title: 'Ответ с таблицей и ссылкой',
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
                  alt={title + ', интерфейс на демонстрационных данных'}
                  className="w-full rounded-xl border border-border object-contain"
                />
                <figcaption className="text-sm text-muted-foreground">
                  {title}. Демонстрационные данные.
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
                Добавь Поли на главный экран
              </h2>
              <p className="mt-1 text-sm text-foreground">
                Приложение открывается отдельно от вкладок браузера после
                установки.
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
            Частые вопросы
          </h2>
          {[
            [
              'Кому доступна Поли?',
              'Поли — учебный прототип для студентов Московского Политеха. После регистрации выбери свою группу.',
            ],
            [
              'Почему расписание иногда пустое?',
              'Поли показывает занятие только при наличии опубликованного расписания для твоей группы. На странице пар есть ссылка на официальный источник.',
            ],
            [
              'Можно пользоваться без интернета?',
              'После загрузки доступна оболочка приложения. Актуальное расписание, синхронизация задач и ответы ИИ требуют сети.',
            ],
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
            Конфиденциальность
          </h2>
          <p>
            Профиль, задачи и история чатов доступны внутри аккаунта. Для ответа
            в чате GigaChat получает вопрос и ограниченный контекст. Голосовой
            ввод использует распознавание браузера после явного нажатия
            микрофона.
          </p>
          <p className="text-sm text-muted-foreground">
            Это описание работы учебного прототипа. Дополнительные сведения
            доступны в настройках аккаунта.
          </p>
        </section>
      </main>
      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 border-t border-border pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <p className="text-sm text-muted-foreground">
          Poly Assistant · Проект студентов Московского Политеха
        </p>
        <a
          className={sectionLink}
          href="mailto:javohir.dev.19@gmail.com?subject=Poly%20Assistant"
        >
          Обратная связь
        </a>
      </footer>
    </div>
  )
}

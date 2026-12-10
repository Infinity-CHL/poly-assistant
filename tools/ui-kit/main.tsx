import '@/shared/i18n'
import { MemoryRouter } from 'react-router'
import { SettingsGroup, SettingsRow } from '@/shared/ui/settings-menu'
import { BottomNavigation } from '@/shared/ui/bottom-navigation'
import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@/shared/theme/theme-provider'
import { useTheme } from '@/shared/theme/theme-context'
import { textScales } from '@/shared/theme/preferences'
import { Button, IconButton } from '@/shared/ui/button'
import { Calendar } from '@/shared/ui/calendar'
import { AdaptivePanel } from '@/shared/ui/adaptive-panel'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import { Input, PasswordInput, SearchInput, Textarea } from '@/shared/ui/fields'
import { Icon } from '@/shared/ui/icon'
import { PreferenceToggle } from '@/shared/ui/preference-toggle'
import { SegmentedChoice } from '@/shared/ui/segmented-choice'
import { ThemeSwitcher } from '@/shared/ui/theme-switcher'
import { PolyPersona } from '@/shared/ui/poly-persona'
import { Avatar, Badge, Card } from '@/shared/ui/surfaces'
import { Skeleton, SkeletonStatus } from '@/shared/ui/skeleton'
import { EmptyState, ErrorState, LoadingState } from '@/shared/ui/states'
import { GroupPicker } from '@/widgets/profile/ui/group-picker'
import { VoiceWave } from '@/shared/ui/voice-wave'
import './showcase.css'

const today = '2026-12-04'
const groups = [
  { id: 'a', code: '261-322' },
  { id: 'b', code: '243-322' },
]
const marks = new Map<string, ReadonlySet<'deadline'>>([
  [today, new Set(['deadline'])],
])

function Showcase() {
  const { preferences, setPreferences } = useTheme()
  const [dialog, showDialog] = useState(false)
  const [panel, showPanel] = useState(false)
  const [group, setGroup] = useState('a')
  const [date, setDate] = useState(today)
  return (
    <main className="mx-auto max-w-[72rem] space-y-4 p-4 wrap-anywhere sm:p-8">
      <header className="flex items-center justify-between gap-3 rounded-xl border border-border bg-assistant-surface p-4 sm:p-6">
        <h1 className="min-w-0 text-display font-semibold tracking-tight">
          Компоненты Поли
        </h1>
        <PolyPersona star motion="none" size={76} />
      </header>
      <Card className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <ThemeSwitcher />
        <div className="grid min-w-0 content-start gap-1">
          <SegmentedChoice
            label="Размер текста"
            value={preferences.textScale}
            options={textScales.map((value) => ({ value, label: value + '%' }))}
            onChange={(textScale) => setPreferences({ textScale })}
          />
        </div>
        <div>
          <PreferenceToggle
            title="Повышенный контраст"
            description="Текст и границы."
            checked={preferences.highContrast}
            onChange={(highContrast) => setPreferences({ highContrast })}
          />
          <PreferenceToggle
            title="Уменьшить движение"
            description="Декоративные анимации."
            checked={!preferences.motion}
            onChange={(reduce) => setPreferences({ motion: !reduce })}
          />
        </div>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-h2 font-semibold">Нижняя навигация</h2>
        <div className="mx-auto max-w-[430px]">
          <BottomNavigation />
        </div>
      </Card>
      <Card className="space-y-3">
        <h2 className="text-h2 font-semibold">Голосовой ввод</h2>
        <div className="flex flex-wrap items-center gap-4">
          <VoiceWave active /> <span>Слушаю</span>
          <VoiceWave /> <span>Пауза</span>
        </div>
      </Card>
      <SettingsGroup title="Настройки">
        <SettingsRow
          title="Оформление"
          value="Системная тема"
          to="#appearance"
          icon="sun"
        />
        <SettingsRow
          title="Специальные возможности"
          value="Текст 125%"
          to="#accessibility"
          icon="monitor"
        />
      </SettingsGroup>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-h2 font-semibold">Действия</h2>
          <div className="flex flex-wrap gap-2">
            <Button>Основное</Button>
            <Button variant="secondary">Вторичное</Button>
            <Button variant="outline">Контурное</Button>
            <Button variant="ghost">Простое</Button>
            <Button variant="destructive">Удалить</Button>
            <Button disabled>Недоступно</Button>
            <Button loading>Сохраняем</Button>
            <IconButton title="Копировать" aria-label="Копировать">
              <Icon name="copy" />
            </IconButton>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              aria-haspopup="dialog"
              onClick={() => showDialog(true)}
            >
              Открыть диалог
            </Button>
            <Button
              variant="outline"
              aria-haspopup="dialog"
              onClick={() => showPanel(true)}
            >
              Открыть панель
            </Button>
          </div>
          <MotionDialog
            open={dialog}
            onDismiss={() => showDialog(false)}
            aria-labelledby="kit-dialog-title"
            className="profile-modal"
          >
            <h2 id="kit-dialog-title" className="mb-3 text-h2">
              Подтвердить действие?
            </h2>
            <Button variant="outline" onClick={() => showDialog(false)}>
              Закрыть диалог
            </Button>
          </MotionDialog>
          <AdaptivePanel
            title="Адаптивная панель"
            open={panel}
            onClose={() => showPanel(false)}
          >
            <p>Панель закрывается клавишей Escape и кнопкой.</p>
          </AdaptivePanel>
        </Card>
        <Card className="space-y-3">
          <h2 className="text-h2 font-semibold">Поля и выбор</h2>
          <div className="grid grid-cols-1 gap-2">
            <label htmlFor="kit-search">Поиск</label>
            <SearchInput id="kit-search" placeholder="Название задачи" />
            <label htmlFor="kit-input">Название</label>
            <Input
              id="kit-input"
              aria-invalid="true"
              aria-describedby="kit-validation"
            />
            <p id="kit-validation" className="text-sm text-destructive">
              Введите название.
            </p>
            <PasswordInput label="Пароль" defaultValue="пример" />
            <label htmlFor="kit-note">Заметка</label>
            <Textarea id="kit-note" rows={2} placeholder="Текст заметки" />
            <GroupPicker
              groups={groups}
              value={group}
              onChange={setGroup}
              loading={false}
              failed={false}
              retry={() => undefined}
            />
            <Calendar
              label="Выбрать дату"
              today={today}
              value={date}
              indicators={marks}
              onChange={setDate}
            />
          </div>
        </Card>
        <Card className="space-y-3">
          <h2 className="text-h2 font-semibold">Карточки и статусы</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Avatar name="Анна Иванова" />
            <Badge tone="brand">Новая</Badge>
            <Badge tone="success">Сохранено</Badge>
            <Badge tone="warning">Срок сегодня</Badge>
            <Badge tone="destructive">Ошибка</Badge>
            <Badge tone="info">Информация</Badge>
          </div>
          <LoadingState label="Загружаем расписание…" />
          <SkeletonStatus label="Загружаем карточки…" className="space-y-2">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="w-2/3" />
          </SkeletonStatus>
          <ErrorState message="Связь с сервером прервалась." />
        </Card>
        <EmptyState
          title="Задач пока нет"
          description="Здесь появятся задания и дедлайны."
          icon="tasks"
        />
      </div>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <ThemeProvider>
    <MemoryRouter initialEntries={['/assistant']}>
      <Showcase />
    </MemoryRouter>
  </ThemeProvider>,
)

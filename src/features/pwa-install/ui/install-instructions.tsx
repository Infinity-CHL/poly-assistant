import { useId } from 'react'
import { Button } from '@/shared/ui/button'
import { Icon, type IconName } from '@/shared/ui/icon'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import { installPlatform } from '../model/install-state'

const iosSteps = [
  ['external', 'Открой Поли в Safari.'],
  [
    'external',
    'Нажми «Поделиться». Кнопка может быть на панели Safari или в меню страницы.',
  ],
  [
    'home',
    'Выбери «На экран „Домой“». Если пункта нет, найди его в списке «Редактировать действия».',
  ],
  [
    'check',
    'Включи «Открыть как веб-приложение», если видишь такой переключатель.',
  ],
  ['check', 'Нажми «Добавить».'],
] as const satisfies ReadonlyArray<readonly [IconName, string]>

const androidSteps = [
  ['external', 'Открой Поли в Chrome.'],
  [
    'more',
    'Открой меню ⋮ и выбери «Установить и создать ярлык» или «Добавить на главный экран».',
  ],
  [
    'check',
    'Выбери «Установить», если браузер предлагает несколько вариантов, и подтверди.',
  ],
] as const satisfies ReadonlyArray<readonly [IconName, string]>

const desktopSteps = [
  ['external', 'Открой Поли во внешнем браузере.'],
  [
    'monitor',
    'Нажми значок установки в адресной строке. Если его нет, проверь пункт установки приложения в меню браузера.',
  ],
  [
    'check',
    'Подтверди установку. Если браузер её не поддерживает, продолжай пользоваться Поли на этой странице.',
  ],
] as const satisfies ReadonlyArray<readonly [IconName, string]>

function Steps({
  items,
}: {
  items: ReadonlyArray<readonly [IconName, string]>
}) {
  return (
    <ol className="space-y-2">
      {items.map(([icon, step], index) => (
        <li key={step} className="flex items-start gap-2 leading-snug">
          <Icon name={icon} className="mt-0.5 size-5 text-accent-foreground" />
          <span>
            <span className="font-medium">{index + 1}.</span> {step}
          </span>
        </li>
      ))}
    </ol>
  )
}

export function InstallInstructions({
  open,
  onDismiss,
}: {
  open: boolean
  onDismiss: () => void
}) {
  const title = useId()
  const { platform, embedded } = installPlatform(
    navigator.userAgent,
    navigator.maxTouchPoints,
  )
  return (
    <MotionDialog
      open={open}
      onDismiss={onDismiss}
      aria-labelledby={title}
      className="pwa-install-sheet overflow-y-auto rounded-t-xl border border-border bg-surface text-foreground shadow-lg backdrop:bg-black/45 sm:rounded-xl"
    >
      <h2 id={title} className="text-h3 font-semibold">
        Установить приложение
      </h2>
      <div className="mt-3 space-y-4 text-sm">
        {embedded && (
          <p className="text-muted-foreground">
            Открой ссылку во внешнем браузере через меню мессенджера или
            скопируй её в Safari или Chrome.
          </p>
        )}
        {platform === 'ios' && (
          <section className="space-y-2" aria-label="iPhone или iPad">
            <h3 className="font-semibold">iPhone и iPad</h3>
            <Steps items={iosSteps} />
          </section>
        )}
        {platform === 'android' && (
          <section className="space-y-2" aria-label="Android">
            <h3 className="font-semibold">Android</h3>
            <Steps items={androidSteps} />
          </section>
        )}
        {platform === 'other' && <Steps items={desktopSteps} />}
      </div>
      <Button
        variant="secondary"
        className="mt-4 w-full sm:w-auto"
        onClick={onDismiss}
      >
        Закрыть
      </Button>
    </MotionDialog>
  )
}

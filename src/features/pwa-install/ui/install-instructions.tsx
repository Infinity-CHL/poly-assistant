import { useId } from 'react'
import type { common } from '@/shared/i18n/common'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui/button'
import { Icon, type IconName } from '@/shared/ui/icon'
import { MotionDialog } from '@/shared/ui/motion-dialog'
import { installPlatform } from '../model/install-state'

const iosSteps = [
  ['external', 'installStep1'],
  [
    'external',
    'installStep2',
  ],
  [
    'home',
    'installStep3',
  ],
  [
    'check',
    'installStep4',
  ],
  ['check', 'installStep5'],
] as const satisfies ReadonlyArray<readonly [IconName, keyof typeof common.ru]>

const androidSteps = [
  ['external', 'installStep6'],
  [
    'more',
    'installStep7',
  ],
  [
    'check',
    'installStep8',
  ],
] as const satisfies ReadonlyArray<readonly [IconName, keyof typeof common.ru]>

const desktopSteps = [
  ['external', 'installStep9'],
  [
    'monitor',
    'installStep10',
  ],
  [
    'check',
    'installStep11',
  ],
] as const satisfies ReadonlyArray<readonly [IconName, keyof typeof common.ru]>

function Steps({
  items,
}: {
  items: ReadonlyArray<readonly [IconName, keyof typeof common.ru]>
}) {
  const { t } = useTranslation()
  return (
    <ol className="space-y-2">
      {items.map(([icon, step], index) => (
        <li key={step} className="flex items-start gap-2 leading-snug">
          <Icon name={icon} className="mt-0.5 size-5 text-accent-foreground" />
          <span>
            <span className="font-medium">{index + 1}.</span> {t(step)}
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
  const { t } = useTranslation()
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
        {t('installTitle')}
      </h2>
      <div className="mt-3 space-y-4 text-sm">
        {embedded && (
          <p className="text-muted-foreground">
            {t('installEmbedded')}
          </p>
        )}
        {platform === 'ios' && (
          <section className="space-y-2" aria-label="iPhone / iPad">
            <h3 className="font-semibold">iPhone / iPad</h3>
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
        {t('close')}
      </Button>
    </MotionDialog>
  )
}

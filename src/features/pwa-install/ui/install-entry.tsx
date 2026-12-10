import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { Card } from '@/shared/ui/surfaces'
import { showInstallOffer } from '../model/install-state'
import { usePwaInstall } from '../model/use-pwa-install'
import { InstallInstructions } from './install-instructions'

export function InstallEntry({
  placement,
}: {
  placement: 'home' | 'settings'
}) {
  const { state, dismiss, requestInstall } = usePwaInstall()
  const [instructions, setInstructions] = useState(false)
  const { t } = useTranslation()
  const home = placement === 'home'
  if (home && !showInstallOffer(state)) return null

  async function install() {
    if ((await requestInstall()) === 'instructions') setInstructions(true)
  }

  const action = (
    <Button
      variant={home ? 'secondary' : 'ghost'}
      disabled={state.prompting}
      aria-haspopup={state.canPrompt ? undefined : 'dialog'}
      onClick={() => void install()}
    >
      <Icon name="monitor" className="size-4" />
      {state.prompting ? t('installWait') : t('installTitle')}
    </Button>
  )

  return (
    <>
      {home ? (
        <Card className="motion-reveal flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-h3 font-semibold">{t('installHomeTitle')}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t('installHomeText')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {action}
            <Button
              variant="ghost"
              disabled={state.prompting}
              onClick={dismiss}
            >
              {t('installLater')}
            </Button>
          </div>
        </Card>
      ) : (
        <div className="py-1">
          {state.installed ? (
            <p
              role="status"
              className="flex min-h-11 items-center gap-2 font-semibold"
            >
              <Icon name="check" className="size-4 text-success" />
              {t('installed')}
            </p>
          ) : (
            action
          )}
        </div>
      )}
      <InstallInstructions
        open={instructions && !state.installed}
        onDismiss={() => setInstructions(false)}
      />
    </>
  )
}

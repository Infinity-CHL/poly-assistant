import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { showInstallOffer } from '../model/install-state'
import { usePwaInstall } from '../model/use-pwa-install'
import { InstallInstructions } from './install-instructions'

export function PreAuthInstallOffer() {
  const { state, dismiss, requestInstall } = usePwaInstall()
  const [instructions, setInstructions] = useState(false)
  const { t } = useTranslation()
  const offer = showInstallOffer(state)
  if (state.installed) return null

  async function install() {
    if ((await requestInstall()) === 'instructions') setInstructions(true)
  }

  return (
    <section
      aria-labelledby="pre-auth-install"
      className={offer ? "space-y-2 rounded-xl border border-border bg-surface p-3" : "flex justify-center"}
    >
      <h2 id="pre-auth-install" className={offer ? "text-sm font-semibold" : "sr-only"}>
        {t('installOffer')}
      </h2>
      <div className="flex flex-wrap items-center gap-x-2">
        <Button
          variant={offer ? "secondary" : "ghost"}
          loading={state.prompting}
          aria-haspopup={state.canPrompt ? undefined : 'dialog'}
          onClick={() => void install()}
          className="px-3"
        >
          <Icon name="monitor" className="size-4" /> {t('installShort')}
        </Button>
        {offer && (
          <Button variant="ghost" className="px-2" onClick={dismiss}>
            {t('installContinue')}
          </Button>
        )}
      </div>
      <InstallInstructions
        open={instructions && !state.installed}
        onDismiss={() => setInstructions(false)}
      />
    </section>
  )
}

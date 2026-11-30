import { useState } from 'react'
import { Button } from '@/shared/ui/button'
import { Icon } from '@/shared/ui/icon'
import { showInstallOffer } from '../model/install-state'
import { usePwaInstall } from '../model/use-pwa-install'
import { InstallInstructions } from './install-instructions'

export function PreAuthInstallOffer() {
  const { state, dismiss, requestInstall } = usePwaInstall()
  const [instructions, setInstructions] = useState(false)
  if (!showInstallOffer(state)) return null

  async function install() {
    if ((await requestInstall()) === 'instructions') setInstructions(true)
  }

  return (
    <section
      aria-labelledby="pre-auth-install"
      className="space-y-2 rounded-xl border border-border bg-surface p-3"
    >
      <h2 id="pre-auth-install" className="text-sm font-semibold">
        Поли на главном экране
      </h2>
      <div className="flex flex-wrap items-center gap-x-2">
        <Button
          variant="secondary"
          loading={state.prompting}
          aria-haspopup={state.canPrompt ? undefined : 'dialog'}
          onClick={() => void install()}
          className="px-3"
        >
          <Icon name="monitor" className="size-4" /> Установить
        </Button>
        <Button variant="ghost" className="px-2" onClick={dismiss}>
          Продолжить в браузере
        </Button>
      </div>
      <InstallInstructions
        open={instructions}
        onDismiss={() => setInstructions(false)}
      />
    </section>
  )
}

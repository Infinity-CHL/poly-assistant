export const installDismissalKey = 'poly-assistant:install-offer-dismissed'

type InstallPrompt = Event & {
  prompt(): Promise<unknown>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface InstallState {
  installed: boolean
  canPrompt: boolean
  prompting: boolean
  dismissed: boolean
}

export type InstallPlatform = 'ios' | 'android' | 'other'

export function installPlatform(userAgent: string, touchPoints: number) {
  const platform: InstallPlatform =
    /iPad|iPhone|iPod/i.test(userAgent) ||
    (/Macintosh/i.test(userAgent) && touchPoints > 1)
      ? 'ios'
      : /Android/i.test(userAgent)
        ? 'android'
        : 'other'
  const iosWebView =
    platform === 'ios' &&
    /AppleWebKit/i.test(userAgent) &&
    !/Safari|CriOS|FxiOS|EdgiOS|OPiOS/i.test(userAgent)
  const embedded =
    iosWebView ||
    /Telegram|Instagram|FBAN|FBAV|FB_IAB|Messenger|WhatsApp|\bLine\/|\bwv\b/i.test(
      userAgent,
    )
  return { platform, embedded }
}

export function showInstallOffer(state: InstallState): boolean {
  return !state.installed && !state.dismissed
}

function isInstallPrompt(event: Event): event is InstallPrompt {
  return (
    'prompt' in event &&
    typeof event.prompt === 'function' &&
    'userChoice' in event &&
    typeof event.userChoice === 'object' &&
    event.userChoice !== null &&
    'then' in event.userChoice &&
    typeof event.userChoice.then === 'function'
  )
}

export function createPwaInstall({
  events,
  displayMode,
  appleStandalone,
  storage,
}: {
  events: EventTarget
  displayMode: Pick<MediaQueryList, 'matches' | 'addEventListener'>
  appleStandalone: () => boolean
  storage: Pick<Storage, 'getItem' | 'setItem'>
}) {
  let prompt: InstallPrompt | undefined
  let installedInTab = false
  let dismissed = false
  try {
    dismissed = storage.getItem(installDismissalKey) === '1'
  } catch {
    // Keep the choice in memory when browser storage is unavailable.
  }
  let state: InstallState = {
    installed: displayMode.matches || appleStandalone(),
    canPrompt: false,
    prompting: false,
    dismissed,
  }
  const listeners = new Set<() => void>()

  function update(changes: Partial<InstallState>) {
    state = { ...state, ...changes }
    listeners.forEach((listener) => listener())
  }

  function dismiss() {
    update({ dismissed: true })
    try {
      storage.setItem(installDismissalKey, '1')
    } catch {
      // Keep the choice in memory when browser storage is unavailable.
    }
  }

  events.addEventListener('beforeinstallprompt', (event) => {
    if (!isInstallPrompt(event)) return
    event.preventDefault()
    if (state.installed) return
    prompt = event
    update({ canPrompt: true })
  })
  events.addEventListener('appinstalled', () => {
    installedInTab = true
    prompt = undefined
    update({ installed: true, canPrompt: false, prompting: false })
  })
  displayMode.addEventListener('change', () => {
    const installed = displayMode.matches || appleStandalone() || installedInTab
    if (installed) prompt = undefined
    update({ installed, canPrompt: Boolean(prompt) })
  })

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    dismiss,
    async requestInstall(): Promise<'handled' | 'instructions'> {
      if (state.installed || state.prompting) return 'handled'
      if (!prompt) return 'instructions'

      const current = prompt
      prompt = undefined
      update({ canPrompt: false, prompting: true })
      try {
        await current.prompt()
        if ((await current.userChoice).outcome === 'dismissed') dismiss()
        return 'handled'
      } catch {
        return state.installed ? 'handled' : 'instructions'
      } finally {
        update({ prompting: false })
      }
    },
  }
}

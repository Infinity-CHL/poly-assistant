import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  createPwaInstall,
  installDismissalKey,
  installPlatform,
  showInstallOffer,
} from '../../src/features/pwa-install/model/install-state.ts'

function setup(
  options: {
    standalone?: boolean
    appleStandalone?: boolean
    saved?: Map<string, string>
  } = {},
) {
  const events = new EventTarget()
  const displayMode = Object.assign(new EventTarget(), {
    matches: options.standalone ?? false,
  })
  const saved = options.saved ?? new Map<string, string>()
  const install = createPwaInstall({
    events,
    displayMode,
    appleStandalone: () => options.appleStandalone ?? false,
    storage: {
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => {
        saved.set(key, value)
      },
    },
  })
  return { install, events, displayMode, saved }
}

function offerNativePrompt(
  events: EventTarget,
  outcome: 'accepted' | 'dismissed',
) {
  let calls = 0
  const event = Object.assign(
    new Event('beforeinstallprompt', { cancelable: true }),
    {
      prompt: async () => {
        calls++
      },
      userChoice: Promise.resolve({ outcome }),
    },
  )
  events.dispatchEvent(event)
  return { event, calls: () => calls }
}

test('standalone is detected by display mode and the iOS legacy flag', async () => {
  for (const options of [{ standalone: true }, { appleStandalone: true }]) {
    const { install } = setup(options)
    assert.equal(install.getSnapshot().installed, true)
    assert.equal(showInstallOffer(install.getSnapshot()), false)
    assert.equal(await install.requestInstall(), 'handled')
  }

  const { install, displayMode } = setup()
  displayMode.matches = true
  displayMode.dispatchEvent(new Event('change'))
  assert.equal(install.getSnapshot().installed, true)
})

test('native installation starts only on request, consumes the event once and reacts to appinstalled', async () => {
  const { install, events } = setup()
  const native = offerNativePrompt(events, 'accepted')
  assert.equal(native.event.defaultPrevented, true)
  assert.equal(install.getSnapshot().canPrompt, true)
  assert.equal(native.calls(), 0)
  const result = install.requestInstall()
  assert.equal(install.getSnapshot().prompting, true)
  assert.equal(await install.requestInstall(), 'handled')
  assert.equal(await result, 'handled')
  assert.equal(native.calls(), 1)
  assert.equal(install.getSnapshot().canPrompt, false)
  events.dispatchEvent(new Event('appinstalled'))
  assert.equal(install.getSnapshot().installed, true)
  assert.equal(showInstallOffer(install.getSnapshot()), false)
})

test('settings still opens manual instructions after dismissing the home offer and reloading', async () => {
  const { install, saved } = setup()
  assert.equal(install.getSnapshot().canPrompt, false)
  assert.equal(await install.requestInstall(), 'instructions')
  install.dismiss()
  assert.equal(saved.get(installDismissalKey), '1')
  const next = setup({ saved }).install
  assert.equal(showInstallOffer(next.getSnapshot()), false)
  assert.equal(await next.requestInstall(), 'instructions')
  assert.equal(await next.requestInstall(), 'instructions')
})

test('rejecting the browser prompt hides the home offer and leaves manual installation available', async () => {
  const { install, events, saved } = setup()
  offerNativePrompt(events, 'dismissed')
  assert.equal(await install.requestInstall(), 'handled')
  assert.equal(install.getSnapshot().installed, false)
  assert.equal(install.getSnapshot().prompting, false)
  assert.equal(saved.get(installDismissalKey), '1')
  assert.equal(await install.requestInstall(), 'instructions')
})

test('iPhone and iPad use Safari instructions and detected messenger browsers get an external-browser hint', () => {
  assert.deepEqual(installPlatform('Mozilla iPhone Safari', 5), {
    platform: 'ios',
    embedded: false,
  })
  assert.equal(installPlatform('Mozilla Macintosh Safari', 5).platform, 'ios')
  assert.equal(installPlatform('Mozilla Macintosh Safari', 0).platform, 'other')
  assert.equal(
    installPlatform('Mozilla iPhone AppleWebKit Mobile', 5).embedded,
    true,
  )
  assert.deepEqual(installPlatform('Mozilla Android; wv Telegram', 5), {
    platform: 'android',
    embedded: true,
  })
})

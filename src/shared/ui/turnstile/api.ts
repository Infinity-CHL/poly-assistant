import { reportTurnstileIssue } from './diagnostics'

const source = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload='
type ReadyCallback = `polyTurnstileOnLoad${number}`

export interface TurnstileApi {
  render(element: HTMLElement, options: {
    sitekey: string
    theme: 'light' | 'dark'
    language: 'ru' | 'en'
    size: 'compact' | 'flexible'
    appearance: 'interaction-only'
    retry: 'never'
    'response-field': false
    'refresh-expired': 'never'
    'refresh-timeout': 'never'
    callback: (token: string) => void
    'error-callback': (code: unknown) => boolean
    'before-interactive-callback': () => void
    'expired-callback': () => void
    'timeout-callback': () => void
    'unsupported-callback': () => void
  }): string
  remove(widget: string): void
}

let loading: Promise<TurnstileApi> | undefined
let attempts = 0

export function loadTurnstile() {
  const browser = window as Window & {
    turnstile?: TurnstileApi
  }
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    const callback: ReadyCallback = `polyTurnstileOnLoad${++attempts}`
    let settled = false
    const timeout = window.setTimeout(() => fail('script-timeout'), 12_000)
    function fail(reason: 'script-load' | 'script-timeout' | 'script-api') {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      Reflect.deleteProperty(browser, callback)
      script.remove()
      reportTurnstileIssue(reason)
      reject(new Error('Turnstile unavailable'))
    }
    function ready() {
      const api = browser.turnstile
      if (settled) return
      if (!api || typeof api.render !== 'function' || typeof api.remove !== 'function')
        return fail('script-api')
      settled = true
      window.clearTimeout(timeout)
      Reflect.deleteProperty(browser, callback)
      resolve(api)
    }
    Reflect.set(browser, callback, ready)
    script.src = source + callback
    script.async = true
    script.addEventListener('error', () => fail('script-load'), { once: true })
    document.head.append(script)
  }).catch((error: unknown) => {
    loading = undefined
    throw error
  })
  return loading
}

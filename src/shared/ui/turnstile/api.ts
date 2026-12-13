const source = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=polyTurnstileOnLoad'

export interface TurnstileApi {
  render(element: HTMLElement, options: {
    sitekey: string
    theme: 'light' | 'dark'
    language: 'ru' | 'en'
    size: 'compact'
    appearance: 'interaction-only'
    retry: 'never'
    'response-field': false
    'refresh-expired': 'never'
    'refresh-timeout': 'never'
    callback: (token: string) => void
    'error-callback': () => boolean
    'expired-callback': () => void
    'timeout-callback': () => void
    'unsupported-callback': () => void
  }): string
  remove(widget: string): void
}

let loading: Promise<TurnstileApi> | undefined

export function loadTurnstile() {
  const browser = window as Window & {
    turnstile?: TurnstileApi
    polyTurnstileOnLoad?: () => void
  }
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    let settled = false
    const timeout = window.setTimeout(fail, 12_000)
    function fail() {
      if (settled) return
      settled = true
      window.clearTimeout(timeout)
      delete browser.polyTurnstileOnLoad
      script.remove()
      reject(new Error('Turnstile unavailable'))
    }
    function ready() {
      const api = browser.turnstile
      if (settled) return
      if (!api) return fail()
      settled = true
      window.clearTimeout(timeout)
      delete browser.polyTurnstileOnLoad
      resolve(api)
    }
    browser.polyTurnstileOnLoad = ready
    script.src = source
    script.async = true
    script.addEventListener('error', fail, { once: true })
    document.head.append(script)
  }).catch((error: unknown) => {
    loading = undefined
    throw error
  })
  return loading
}

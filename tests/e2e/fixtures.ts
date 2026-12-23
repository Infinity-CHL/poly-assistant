import { test as base, expect } from '@playwright/test'
import { emailFor, password, sessionFor, type Account } from './data'
import { origin } from './config'

export type Qa = {
  state: (patch?: Record<string, unknown>) => Promise<{
    taskWrites: number
    assistantCalls: number
    historyReads: number
    decisions: number
    pioneerDisplayed: boolean
    profiles: number
    photos: string[]
    captchaPasswordChecks: boolean[]
    oauthExchanges: number
    tables: Record<string, Record<string, unknown>[]>
  }>
  signIn: (account?: Account) => Promise<void>
  useSession: (account?: Account, expired?: boolean) => Promise<void>
}

export const test = base.extend<{ qa: Qa; firstLanguageVisit: boolean; initialLanguage: void }>({
  firstLanguageVisit: [false, { option: true }],
  initialLanguage: [async ({ context, firstLanguageVisit }, use) => {
    // Most scenarios assert Russian labels. The first-visit regression
    // exercises browser detection with empty storage.
    if (!firstLanguageVisit) await context.addInitScript(() => {
      if (!localStorage.getItem('poly-assistant:language'))
        localStorage.setItem('poly-assistant:language', 'ru')
    })
    await use()
  }, { auto: true }],
  qa: async ({ context, page }, use) => {
    const response = await context.request.post('/__qa/scenario')
    expect(response.status()).toBe(201)
    const { id } = await response.json()
    await context.setExtraHTTPHeaders({ 'x-poly-qa': id })
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url())
      return url.origin === origin
        ? route.continue()
        : route.abort('blockedbyclient')
    })
    await use({
      async state(patch) {
        const response = patch
          ? await context.request.post('/__qa/state', { data: patch })
          : await context.request.get('/__qa/state')
        expect(response.ok()).toBeTruthy()
        return response.json()
      },
      async signIn(account = 'first') {
        await page.goto('/login')
        await page.getByLabel('Email', { exact: true }).fill(emailFor(account))
        await page.getByLabel('Пароль', { exact: true }).fill(password)
        await page.getByRole('button', { name: 'Войти', exact: true }).click()
        await expect(page).toHaveURL(origin + '/')
      },
      async useSession(account = 'first', expired = false) {
        await context.addInitScript(
          (session) => {
            if (!sessionStorage.getItem('poly-qa-session')) {
              localStorage.setItem('sb-127-auth-token', JSON.stringify(session))
              sessionStorage.setItem('poly-qa-session', '1')
            }
          },
          sessionFor(account, expired),
        )
      },
    })
  },
})

export { expect }

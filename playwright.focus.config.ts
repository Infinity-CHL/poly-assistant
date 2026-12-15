import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

export default defineConfig({
  ...base,
  testMatch: [
    '**/mobile-focus.spec.ts',
    '**/accessibility-settings.spec.ts',
    '**/settings-navigation.spec.ts',
    '**/bottom-navigation.spec.ts',
    '**/account-integrity.spec.ts',
    '**/social-auth.spec.ts',
    '**/schedule-2.0.spec.ts',
    '**/chat-layout.spec.ts',
    '**/task-proposals.spec.ts',
    '**/staff-console.spec.ts',
    '**/push-settings.spec.ts',
    '**/welcome.spec.ts',
    '**/international.spec.ts',
    '**/localization.spec.ts',
    '**/release-candidate.spec.ts',
    '**/route-loading.spec.ts',
    '**/smart-day.spec.ts',
    '**/personalization.spec.ts',
    '**/assistant.spec.ts',
    '**/application-reliability.spec.ts',
    '**/pwa.spec.ts',
    ...(process.env.QA_TURNSTILE === 'true' || process.env.QA_CAPTCHA_UPGRADE === 'true' ? ['**/turnstile.spec.ts'] : []),
    ...(process.env.QA_GUEST_ORIGIN ? ['**/guest-experience.spec.ts'] : []),
    '**/product-metrics-feedback.spec.ts',
  ],
  outputDir: 'test-results/mobile-focus',
  reporter: 'list',
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    {
      name: 'ios-webkit',
      use: {
        ...devices['iPhone 13'],
        browserName: 'webkit',
        // Keep Chromium-only command line arguments out of WebKit.
        launchOptions: {},
      },
    },
  ],
})

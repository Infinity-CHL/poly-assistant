import { defineConfig } from '@playwright/test'
import base from './playwright.config'

const origin = 'http://127.0.0.1:4176'
export default defineConfig({
  ...base,
  testDir: './tests/ui-kit',
  outputDir: 'test-results/ui-kit',
  reporter: 'list',
  use: { ...base.use, baseURL: origin },
  webServer: { ...base.webServer, command: 'npm run ui:kit', url: origin },
})

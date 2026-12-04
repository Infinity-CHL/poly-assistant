import { defineConfig } from '@playwright/test'
import base from './playwright.config'

const origin = 'http://127.0.0.1:' + (process.env.PERSONA_PORT || '4177')
export default defineConfig({
  ...base, testDir: './tests/persona', outputDir: 'test-results/persona',
  use: { ...base.use, baseURL: origin },
  webServer: { ...base.webServer, command: 'npm run persona:lab', url: origin },
})

import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './hosting-tests',
  timeout: 60_000,
  use: {
    baseURL: 'https://127.0.0.1:18787',
    ignoreHTTPSErrors: true, // Only the loopback test certificate.
    launchOptions: { executablePath: process.env.QUEST_BROWSER_PATH },
  },
})

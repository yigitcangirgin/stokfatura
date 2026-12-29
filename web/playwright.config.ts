import { defineConfig, devices } from '@playwright/test'

declare const process: { env: Record<string, string | undefined> }

/** Runs against an app with the demo data that is already up, by default the one from compose.yaml. */
export default defineConfig({
  testDir: './e2e',
  // The tests share one database.
  workers: 1,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    // The installed browser, so that nothing has to be downloaded.
    channel: 'chrome',
    baseURL: process.env.E2E_URL ?? 'http://127.0.0.1:8080',
    locale: 'tr-TR',
    trace: 'retain-on-failure',
  },
})

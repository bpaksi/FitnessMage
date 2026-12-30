import { defineConfig, devices } from '@playwright/test'
import { appEnv, BASE_URL, PORT } from './e2e/support/env'

export default defineConfig({
  testDir: './e2e',
  testMatch: '*.spec.ts',
  // One app server and one database: run serially so every run is the same.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 60_000,
  // The sanitizer is the only producer of shareable artifacts (e2e-artifacts/).
  reporter: [['list'], ['./e2e/support/sanitize-reporter.ts']],
  use: {
    baseURL: BASE_URL,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    serviceWorkers: 'block',
    // No screenshots or video: pixels cannot be scrubbed.
    screenshot: 'off',
    video: 'off',
    trace: { mode: 'retain-on-failure', screenshots: false, snapshots: true, sources: false },
  },
  projects: [
    {
      name: 'phone',
      testMatch: 'phone.spec.ts',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: 'desktop',
      testMatch: 'desktop.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: `pnpm exec next build && node --import ./e2e/support/offline-fetch.mjs node_modules/next/dist/bin/next start -p ${PORT}`,
    url: `${BASE_URL}/landing`,
    env: appEnv(),
    // Never reuse a server: it might not have the offline stubs or point at real data.
    reuseExistingServer: false,
    timeout: 300_000,
  },
})

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  retries: 0,
  use: {
    headless: true,
    acceptDownloads: true,
    viewport: { width: 1280, height: 800 },
  },
  webServer: [
    {
      command: 'corepack pnpm --filter @quizora/studio preview --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: 'corepack pnpm --filter @quizora/viewer preview --port 4174 --strictPort',
      url: 'http://localhost:4174',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});

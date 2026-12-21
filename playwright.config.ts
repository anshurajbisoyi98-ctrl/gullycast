import { defineConfig, devices } from '@playwright/test';

// Needs a build first: `pnpm build && pnpm test:e2e`. Starts its own server.
export default defineConfig({
  testDir: 'tests/e2e', workers: 3, fullyParallel: true, timeout: 45_000, reporter: 'list',
  globalSetup: './tests/e2e/setup.ts',
  use: { baseURL: 'http://localhost:3121', ...devices['Pixel 7'], channel: 'chromium', // the full browser: the cut-down headless one has no notifications
    serviceWorkers: 'allow', trace: 'retain-on-failure' },
});

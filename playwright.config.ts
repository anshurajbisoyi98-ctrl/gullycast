import { defineConfig, devices } from '@playwright/test';

const phone = { ...devices['Pixel 7'], channel: 'chromium', serviceWorkers: 'allow' } as const; // the full browser: the cut-down headless one has no notifications
// Builds the site and starts its own servers: see tests/e2e/setup.ts.
export default defineConfig({
  testDir: 'tests/e2e', workers: 5, fullyParallel: true, timeout: 45_000, reporter: 'list',
  globalSetup: './tests/e2e/setup.ts',
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'together', testMatch: 'fan.spec.ts', use: { ...phone, baseURL: 'http://localhost:3121' } },
    { name: 'split', testMatch: 'fan.spec.ts', use: { ...phone, baseURL: 'http://localhost:4121' } },
    { name: 'match', testMatch: 'match.spec.ts', use: { ...phone, baseURL: 'http://localhost:3122' } },
  ],
});

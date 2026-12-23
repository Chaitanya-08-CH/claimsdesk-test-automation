import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { mainUrl, quietUrl } from './src/app/urls.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const isCI = !!process.env.CI;
const chromium = { ...devices['Desktop Chrome'], baseURL: mainUrl };
const smoke = (name: 'firefox' | 'webkit', device: string) => ({
  name: `smoke-${name}`,
  testDir: 'tests/ui',
  grep: /@smoke/,
  use: { ...devices[device], baseURL: mainUrl },
  metadata: { browser: name },
});

export default defineConfig({
  globalSetup: './src/app/setup.ts',
  fullyParallel: true,
  forbidOnly: isCI,
  // A test that passes only on its second try is reported as flaky, never as passed.
  retries: isCI ? 1 : 0,
  timeout: 30_000,
  reporter: [['list'], ['html', { open: 'never' }], ['./src/report/reporter.ts']],
  use: { trace: isCI ? 'retain-on-failure' : 'off', screenshot: 'only-on-failure' },
  projects: [
    {
      name: 'main',
      testDir: 'tests',
      testIgnore: ['quiet/**', 'unit/**'],
      use: chromium,
      metadata: { browser: 'chromium' },
    },
    {
      // One at a time, on an app that nothing else is using.
      name: 'quiet',
      testDir: 'tests/quiet',
      fullyParallel: false,
      workers: 1,
      use: { ...chromium, baseURL: quietUrl },
      metadata: { browser: 'chromium' },
    },
    // ALL_BROWSERS=1 needs `npx playwright install firefox webkit` once.
    ...(process.env.ALL_BROWSERS
      ? [smoke('firefox', 'Desktop Firefox'), smoke('webkit', 'Desktop Safari')]
      : []),
  ],
});

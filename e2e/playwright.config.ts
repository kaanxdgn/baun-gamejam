import { defineConfig, devices } from '@playwright/test';

process.env.E2E_PASSWORD ??= 'uctan uca deneme sifresi';
const url = `http://localhost:${process.env.E2E_PORT ?? 3100}`;
export default defineConfig({
  expect: { timeout: 10_000 },
  testDir: '.', workers: 1, timeout: 30_000,
  reporter: [['list'], ['junit', { outputFile: '../reports/e2e-tests.xml' }]],
  use: { baseURL: url, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', trace: 'retain-on-failure', channel: process.env.PW_CHANNEL },
  projects: [{ name: 'masaustu', testIgnore: 'mobile.spec.ts', use: { viewport: { width: 1280, height: 800 } } }, { name: 'mobil', use: { ...devices['Pixel 7'] }, testMatch: 'mobile.spec.ts' }],
  webServer: { command: 'node apps/api/dist/test/e2e-server.js', cwd: '..', url: `${url}/api/health`, reuseExistingServer: false, env: { E2E_PASSWORD: process.env.E2E_PASSWORD, E2E_PORT: process.env.E2E_PORT ?? '3100' } },
});

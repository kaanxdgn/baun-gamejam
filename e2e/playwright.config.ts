import { defineConfig, devices } from '@playwright/test';

process.env.E2E_PASSWORD ??= 'uctan uca deneme sifresi';
export default defineConfig({
  testDir: '.', workers: 1, timeout: 30_000,
  reporter: [['list'], ['junit', { outputFile: '../reports/e2e-tests.xml' }]],
  use: { baseURL: 'http://localhost:3100', locale: 'tr-TR', timezoneId: 'Europe/Istanbul', trace: 'retain-on-failure', channel: process.env.PW_CHANNEL },
  projects: [{ name: 'masaustu', testIgnore: 'mobile.spec.ts', use: { viewport: { width: 1280, height: 800 } } }, { name: 'mobil', use: { ...devices['Pixel 7'] }, testMatch: 'mobile.spec.ts' }],
  webServer: { command: 'node apps/api/dist/test/e2e-server.js', cwd: '..', url: 'http://localhost:3100/api/health', reuseExistingServer: false, env: { E2E_PASSWORD: process.env.E2E_PASSWORD } },
});

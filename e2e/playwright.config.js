// @ts-check
const path = require('node:path');
const { defineConfig, devices } = require('@playwright/test');
const env = require('./support/env');

const isCI = Boolean(process.env.CI);

module.exports = defineConfig({
  testDir: './tests',
  // Testler tek veritabanını paylaşır ve aynı anda tek açık acil durum olayı olabilir;
  // bu yüzden şimdilik tek işçiyle çalışılır.
  workers: 1,
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: env.BASE_URL,
    locale: 'tr-TR',
    timezoneId: 'Europe/Istanbul',
    // İz kaydı yalnızca CI'da ve yalnızca hata olduğunda saklanır.
    trace: isCI ? 'retain-on-failure' : 'off',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'masaustu',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } },
    },
    {
      // iPhone 13 ölçüleri, Chromium ile (WebKit kurulu olmak zorunda değil).
      name: 'telefon',
      use: { ...devices['iPhone 13'], browserName: 'chromium' },
    },
  ],
  webServer: [
    {
      command: 'node scripts/start-backend.js',
      cwd: __dirname,
      url: `${env.BACKEND_URL}/api/health`,
      timeout: 120_000,
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe',
    },
    {
      command: `npx vite --port ${env.FRONTEND_PORT} --strictPort`,
      cwd: path.resolve(__dirname, '../frontend'),
      url: env.BASE_URL,
      timeout: 60_000,
      reuseExistingServer: false,
      env: {
        API_PROXY_TARGET: env.BACKEND_URL,
        // Mock modu kapalı olmalı: testler gerçek API ile çalışır.
        VITE_USE_MOCK: 'false',
        VITE_KIOSK_KEY: '',
      },
    },
  ],
});

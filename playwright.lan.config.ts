import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e-lan',
  timeout: 60_000,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4175',
    launchOptions: { executablePath: process.env.CHROME_PATH || undefined },
  },
  webServer: {
    command: 'npm run build -- --configLoader runner && SHOW_BIND=127.0.0.1 SHOW_PASSWORD=testpass node server.mjs --port=4175',
    url: 'http://127.0.0.1:4175/',
    timeout: 60_000,
    reuseExistingServer: false,
  },
});

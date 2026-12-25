import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  workers: 2,
  use: {
    baseURL: 'http://localhost:4174',
    viewport: { width: 1440, height: 900 },
    // Set CHROME_PATH to use an installed Chrome instead of `npx playwright install chromium`.
    launchOptions: { executablePath: process.env.CHROME_PATH || undefined },
  },
  webServer: { command: 'npx vite build && npx vite preview --port 4174 --strictPort', url: 'http://localhost:4174', timeout: 60_000 },
});

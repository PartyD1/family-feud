import { defineConfig } from '@playwright/test';

const baseURL = process.env.BASE_URL || 'http://localhost:4174';
/** Start every test past the password screen. */
const unlocked = { name: 'parivaar.unlocked', value: JSON.stringify('1a96678761d6a58449ba36c880c9bb56ae11437642ddb2b48052f7255aaddf1b') };

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  workers: 2,
  use: {
    baseURL,
    storageState: { cookies: [], origins: [{ origin: baseURL, localStorage: [unlocked] }] },
    viewport: { width: 1440, height: 900 },
    // Set CHROME_PATH to use an installed Chrome instead of `npx playwright install chromium`.
    launchOptions: { executablePath: process.env.CHROME_PATH || undefined },
  },
  // Set BASE_URL to test a deployed site.
  webServer: process.env.BASE_URL ? undefined : { command: 'npx vite build && npx vite preview --port 4174 --strictPort', url: 'http://localhost:4174', timeout: 60_000 },
});

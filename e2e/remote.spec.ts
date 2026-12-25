import { expect, test } from '@playwright/test';

const locked = { storageState: { cookies: [], origins: [] } };

test('the password guards the host and TV, but not the buzzer', async ({ browser }) => {
  const page = await (await browser.newContext(locked)).newPage();
  for (const path of ['/#tv=ABCD', '/']) {
    await page.goto('about:blank');
    await page.goto(path);
    await expect(page.getByLabel('Password')).toBeVisible();
    await expect(page.locator('.tv, .host')).toHaveCount(0);
  }
  await page.getByLabel('Password').fill('nope');
  await page.getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('alert')).toContainText('not it');
  await page.goto('about:blank');
  await page.goto('/#buzz');
  await expect(page.getByText('Enter the room code')).toBeVisible();
});

/** Needs the internet. The second laptop's clock is wrong by a minute, as real ones can be. */
test('a display on another laptop follows the host', async ({ browser, page: host }) => {
  await host.goto('/');
  await host.getByRole('button', { name: /Phone buzzers/ }).click();
  const url = await host.getByTestId('tv-url').innerText();
  await host.getByRole('button', { name: 'Close' }).click();
  const other = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await other.addInitScript(() => { const real = Date.now; Date.now = () => real() - 60_000; });
  const tv = await other.newPage();
  await tv.goto('/#tv');
  await tv.getByLabel('Room code').fill(url.split('=')[1]);
  await tv.getByRole('button', { name: 'Connect' }).click();
  await expect(tv.locator('.standby')).toBeVisible({ timeout: 15_000 });
  await expect(host.getByRole('button', { name: 'TV connected' })).toBeVisible();
  await host.getByRole('button', { name: 'Start the show' }).click();
  for (let i = 0; i < 5; i++) await host.keyboard.press('n');
  await expect(tv.locator('.tiles')).toBeVisible();
  await host.keyboard.press('a');
  await expect(tv.getByText('Buzzed in first')).toBeVisible();
  await host.keyboard.press('1');
  await expect(tv.locator('.tile.open')).toHaveCount(1);
  await host.getByRole('button', { name: 'Play', exact: true }).click();
  await host.keyboard.press(' ');
  await host.waitForTimeout(2200);
  const left = Number(await host.getByTestId('host-timer').innerText());
  expect(Math.abs(Number(await tv.getByRole('timer').innerText()) - left)).toBeLessThanOrEqual(1);
  await tv.reload();
  await expect(tv.locator('.tile.open')).toHaveCount(1, { timeout: 15_000 });
  await expect(tv.locator('button, input')).toHaveCount(0);
});

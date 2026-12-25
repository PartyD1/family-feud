import { expect, test } from '@playwright/test';

test('both laptops unlock and share the live board through the local server', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const tvContext = await browser.newContext();
  await tvContext.addInitScript(() => {
    const realNow = Date.now;
    Date.now = () => realNow() + 300_000;
  });
  const host = await hostContext.newPage();
  const tv = await tvContext.newPage();

  await host.goto('http://127.0.0.1:4175/');
  await tv.goto('http://localhost:4175/#tv');
  await expect(host.getByRole('heading', { name: 'Enter show password' })).toBeVisible();
  await expect(tv.getByRole('heading', { name: 'Enter show password' })).toBeVisible();
  const lockedAsset = await tv.request.get('http://localhost:4175/sounds/intro.mp3');
  expect(lockedAsset.status()).toBe(401);

  await host.getByLabel('Password').fill('wrong');
  await host.getByRole('button', { name: 'Unlock screen' }).click();
  await expect(host.getByRole('alert')).toContainText('Incorrect password');
  await host.getByLabel('Password').fill('testpass');
  await host.getByRole('button', { name: 'Unlock screen' }).click();
  await expect(host.getByRole('button', { name: 'Start the show' })).toBeVisible();

  await tv.getByLabel('Password').fill('testpass');
  await tv.getByRole('button', { name: 'Unlock screen' }).click();
  await expect(host.getByRole('button', { name: 'TV connected' })).toBeVisible();
  await expect(tv.getByText('Survey Showdown')).toBeVisible();
  await expect(host.getByText('Second laptop:')).toBeVisible();

  await host.getByRole('button', { name: 'Start the show' }).click();
  for (let i = 0; i < 5; i++) await host.keyboard.press('n');
  await expect(tv.locator('.question')).toBeVisible();
  expect(await tv.locator('.tile:not(.blank)').count()).toBeGreaterThanOrEqual(5);
  await host.keyboard.press('a');
  await host.keyboard.press('1');
  await expect(tv.locator('.tile.open')).toHaveCount(1);
  await host.keyboard.press('u');
  await expect(tv.locator('.tile.open')).toHaveCount(0);
  await tv.reload();
  await expect(tv.locator('.question')).toBeVisible();
  await host.keyboard.press('a');
  await host.keyboard.press('1');
  await host.getByRole('button', { name: 'Play', exact: true }).click();
  await host.keyboard.press('Space');
  await expect.poll(() => tv.evaluate(() => {
    const timer = JSON.parse(localStorage.getItem('parivaar.view')!).timer;
    return timer.startedAt === null ? null : Date.now() - timer.startedAt;
  })).toBeLessThan(5000);
  await tv.mouse.click(300, 300);
  await expect(host.getByRole('button', { name: 'Sound on TV' })).toBeVisible();
  await hostContext.close();
  await tvContext.close();
});

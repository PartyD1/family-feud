import { expect, test, type Page } from '@playwright/test';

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

/** Needs the internet. */
test('sound plays on the other laptop, and comes back when it leaves', async ({ browser }) => {
  const laptop = async (): Promise<Page> => {
    const context = await browser.newContext();
    await context.addInitScript(() => {
      const w = window as unknown as { sounds: number };
      w.sounds = 0;
      for (const node of [OscillatorNode, AudioBufferSourceNode]) {
        const start = node.prototype.start as (...a: number[]) => void;
        node.prototype.start = function (...a: number[]) { w.sounds++; return start.apply(this, a); };
      }
    });
    return context.newPage();
  };
  const sounds = (p: Page) => p.evaluate(() => (window as unknown as { sounds: number }).sounds);
  const [host, tv] = [await laptop(), await laptop()];
  await host.goto('/');
  await host.getByRole('button', { name: /Phone buzzers/ }).click();
  const room = await host.getByTestId('room').innerText();
  await host.getByRole('button', { name: 'Close' }).click();
  await host.getByRole('button', { name: 'Start the show' }).click();

  // Until the display has been clicked its browser stays silent, so the host keeps the sound.
  // The test tool counts as a click from the start, so the lock is imitated here.
  await tv.addInitScript(() => {
    let clicked = false;
    window.addEventListener('pointerdown', () => { clicked = true; }, true);
    const state = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state')!;
    Object.defineProperty(BaseAudioContext.prototype, 'state', { get() { return clicked ? state.get!.call(this) : 'suspended'; } });
  });
  await tv.goto(`/#tv=${room}`);
  await expect(tv.getByText('Click anywhere to turn on the sound')).toBeVisible({ timeout: 15_000 });
  await host.keyboard.press('n');
  await expect.poll(() => sounds(host)).toBeGreaterThan(0);
  expect(await sounds(tv)).toBe(0);

  await tv.mouse.click(300, 300);
  await expect(tv.getByText('Click anywhere to turn on the sound')).toHaveCount(0);
  await expect(host.getByRole('button', { name: 'Sound on TV' })).toBeVisible();
  const quiet = await sounds(host);
  for (let i = 0; i < 4; i++) await host.keyboard.press('n');
  await host.keyboard.press('a');
  await expect.poll(() => sounds(tv)).toBeGreaterThan(2);
  const beforeTicks = await sounds(tv);
  await host.keyboard.press(' ');
  await host.waitForTimeout(2500);
  expect(await sounds(tv)).toBeGreaterThan(beforeTicks + 1);
  expect(await sounds(host)).toBe(quiet);

  await tv.close();
  await expect(host.getByRole('button', { name: 'Sound', exact: true })).toBeVisible({ timeout: 10_000 });
  await host.keyboard.press('1');
  await expect.poll(() => sounds(host)).toBeGreaterThan(quiet);
});

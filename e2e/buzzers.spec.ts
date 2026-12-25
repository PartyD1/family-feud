import { expect, test, type Page } from '@playwright/test';

/** Needs the internet: phones reach the host through the live relay. */
test('two phones buzz in, and the host can still choose by hand', async ({ browser }) => {
  const hostContext = await browser.newContext();
  const host = await hostContext.newPage();
  await host.goto('/');
  await host.getByRole('button', { name: /Phone buzzers/ }).click();
  const room = await host.getByTestId('room').innerText();
  const phone = async (team: number): Promise<Page> => {
    const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.goto(`/#buzz=${room}`);
    await page.locator(`.buzz-team.team-${team}`).tap({ timeout: 15_000 });
    return page;
  };
  const [a, b] = [await phone(0), await phone(1)];
  await expect(host.getByTestId('phones-0')).toContainText('Phone ready');
  await expect(host.getByTestId('phones-1')).toContainText('Phone ready');
  await host.screenshot({ path: 'test-results/host-modal.png' });
  await host.getByRole('button', { name: 'Close' }).click();
  await host.getByRole('button', { name: 'Start the show' }).click();
  await expect(a.locator('.buzz-button')).toBeDisabled();
  const step = () => host.evaluate(() => JSON.parse(localStorage.getItem('parivaar.game')!).present.round?.faceoff);
  for (let i = 0; i < 12 && (await step())?.step !== 'open'; i++) await host.keyboard.press('n');

  // Phone B is first; phone A is locked out.
  await expect(a.locator('.buzz-button')).toHaveText('BUZZ!');
  await a.screenshot({ path: 'test-results/phone-open.png' });
  await b.locator('.buzz-button').tap();
  await expect(b.locator('.buzz-button')).toHaveText('You’re first!');
  await expect(a.locator('.buzz-button')).toHaveText('Too late');
  await b.screenshot({ path: 'test-results/phone-won.png' });
  expect((await step()).turn).toBe(1);

  // Cancelling the buzz re-arms both phones, and a manual pick still locks them.
  await host.keyboard.press('u');
  await expect(b.locator('.buzz-button')).toHaveText('BUZZ!');
  await host.getByRole('button', { name: /buzzed/ }).first().click();
  await expect(a.locator('.buzz-button')).toHaveText('You’re first!');
  expect((await step()).turn).toBe(0);

  // Both at once: exactly one gets in.
  await host.keyboard.press('u');
  await expect(a.locator('.buzz-button')).toHaveText('BUZZ!');
  await expect(b.locator('.buzz-button')).toHaveText('BUZZ!');
  await Promise.all([a.locator('.buzz-button').tap(), b.locator('.buzz-button').tap()]);
  await expect(host.getByLabel("Player's answer")).toBeEnabled();
  const winner = (await step()).turn;
  await expect([a, b][winner].locator('.buzz-button')).toHaveText('You’re first!');
  await expect([a, b][1 - winner].locator('.buzz-button')).toHaveText('Too late');

  // A phone that reloads keeps its team.
  await a.reload();
  await expect(a.locator('.buzz-button')).toBeVisible({ timeout: 15_000 });
});

test('each team can only have one phone', async ({ browser, page: host }) => {
  await host.goto('/');
  await host.getByRole('button', { name: /Phone buzzers/ }).click();
  const room = await host.getByTestId('room').innerText();
  const open = async () => {
    const page = await (await browser.newContext()).newPage();
    await page.goto(`/#buzz=${room}`);
    await expect(page.locator('.buzz-team')).toHaveCount(2, { timeout: 15_000 });
    return page;
  };
  const [a, b, c] = [await open(), await open(), await open()];

  // Two phones tapping the same team together: one gets it, the other is sent back.
  await Promise.all([a, b].map((p) => p.locator('.buzz-team.team-0').click()));
  await expect(c.locator('.buzz-team.team-0')).toBeDisabled();
  await expect.poll(async () => (await a.locator('.buzz-play').count()) + (await b.locator('.buzz-play').count())).toBe(1);
  const [holder, loser] = (await a.locator('.buzz-play').count()) ? [a, b] : [b, a];
  await expect(loser.locator('.buzz-team.team-0')).toBeDisabled();
  await loser.locator('.buzz-team.team-1').click();
  await expect(c.locator('.buzz-team.team-1')).toBeDisabled();

  // Switching cannot take a team that has a phone, and leaving frees the place.
  await holder.getByRole('button', { name: 'Switch team' }).click();
  await expect(holder.locator('.buzz-team.team-1')).toBeDisabled();
  await expect(c.locator('.buzz-team.team-0')).toBeEnabled();
  await c.locator('.buzz-team.team-0').click();
  await expect(holder.locator('.buzz-team.team-0')).toBeDisabled();

  // The host can free a place, and closing a phone frees it too.
  await host.getByRole('button', { name: 'Remove phone for Team Blue' }).click();
  await expect(c.getByRole('alert')).toContainText('The host removed this phone');
  await holder.locator('.buzz-team.team-0').click();
  await expect(holder.locator('.buzz-play')).toBeVisible();
  await expect(host.getByTestId('phones-0')).toContainText('Phone ready');
  await loser.close();
  await expect(c.locator('.buzz-team.team-1')).toBeEnabled({ timeout: 15_000 });
});

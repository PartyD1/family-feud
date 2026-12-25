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
  await expect(host.getByTestId('phones-0')).toContainText('1 phone ready');
  await expect(host.getByTestId('phones-1')).toContainText('1 phone ready');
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

import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { GameState, Question } from '../src/game/types';

const questions = JSON.parse(readFileSync('src/data/questions.json', 'utf8')) as Question[];
const byId = new Map(questions.map((q) => [q.id, q]));

class Show {
  constructor(readonly host: Page, readonly tv: Page) {}

  static async open(context: BrowserContext, host: Page, setup?: (host: Page) => Promise<void>) {
    await host.goto('/');
    await setup?.(host);
    const [tv] = await Promise.all([context.waitForEvent('page'), host.getByRole('button', { name: 'Open Audience Display' }).click()]);
    await tv.setViewportSize({ width: 1920, height: 1080 });
    await expect(host.getByText('TV connected')).toBeVisible();
    await host.getByRole('button', { name: 'Start the show' }).click();
    return new Show(host, tv);
  }

  async key(...keys: string[]) { for (const k of keys) await this.host.keyboard.press(k); }
  state(): Promise<GameState> { return this.host.evaluate(() => JSON.parse(localStorage.getItem('parivaar.game')!).present); }
  async question() { return byId.get((await this.state()).round!.questionId)!; }
  async toFaceoff() { await this.key('n', 'n', 'n', 'n', 'n'); await expect(this.tv.locator('.tiles')).toBeVisible(); }
  async play() { await this.host.getByRole('button', { name: 'Play', exact: true }).click(); }
  async clear() { const n = (await this.question()).answers.length; for (let i = 2; i <= n; i++) await this.key(String(i)); }
  async say(text: string) { const box = this.host.getByLabel("Player's answer"); await box.fill(text); await box.press('Enter'); }
  async finaleAnswer(rank: number) {
    const f = (await this.state()).finale!;
    await this.say(byId.get(f.questionIds[f.current])!.answers[rank].text);
    await this.host.waitForTimeout(40);
  }
  /** Everything a viewer could dig out of the TV window. */
  tvContents() { return this.tv.evaluate(() => document.documentElement.outerHTML + (localStorage.getItem('parivaar.view') ?? '')); }
}

const oneRound = async (host: Page) => {
  const rounds = host.getByLabel('Number of rounds');
  await rounds.fill('1');
  await rounds.press('Enter');
};

test('setup requires two players only when the finale is enabled', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sound settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Sound' })).toContainText('Opening music');
  await expect(page.getByRole('dialog', { name: 'Sound' })).toContainText('Change of control (face-off or pass)');
  await expect(page.getByRole('dialog', { name: 'Sound' })).toContainText('Round win / points awarded');
  await expect(page.getByRole('dialog', { name: 'Sound' })).toContainText('Face-off question reveal');
  await page.getByRole('dialog', { name: 'Sound' }).getByRole('button', { name: 'Close' }).click();
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Remove player 1' }).first().click();
  await expect(page.getByRole('status')).toContainText('needs two players for the Lightning Finale');
  await expect(page.getByRole('button', { name: 'Start the show' })).toBeDisabled();
  await page.getByRole('group', { name: 'Finale' }).getByRole('button', { name: 'Skip it' }).click();
  await expect(page.getByRole('button', { name: 'Start the show' })).toBeEnabled();
});

test('the supplied opening and round-win recordings are bundled and decodable', async ({ page }) => {
  await page.goto('/');
  const durations = await page.evaluate(async () => {
    const audio = new AudioContext();
    const files = ['intro.mp3', 'round-win.mp3'];
    const decoded = await Promise.all(files.map(async (file) => {
      const response = await fetch(`/sounds/${file}`);
      if (!response.ok) throw new Error(`${file}: ${response.status}`);
      return audio.decodeAudioData(await response.arrayBuffer());
    }));
    await audio.close();
    return decoded.map((buffer) => buffer.duration);
  });
  expect(durations[0]).toBeGreaterThan(28);
  expect(durations[1]).toBeGreaterThan(7);
});

test('face-off, play, three strikes and a steal stay in step on both screens', async ({ context, page }) => {
  const show = await Show.open(context, page);
  await expect(show.tv.getByText('Survey Showdown')).toBeVisible();
  await show.toFaceoff();
  const q = await show.question();
  await expect(show.tv.locator('.question')).toHaveText(q.question);
  await expect(show.tv.locator('.tile:not(.blank)')).toHaveCount(q.answers.length);

  await show.key('b', '3');
  await expect(show.host.getByTestId('prompt')).toContainText('Team Blue');
  await show.key('2');
  await expect(show.tv.getByText('Takes control')).toBeVisible();
  await expect(show.tv.locator('.podium.active')).toContainText('Team Blue');
  await show.host.getByRole('button', { name: /Pass to Team Rose/ }).click();
  await expect(show.tv.locator('.podium.active')).toContainText('Team Rose');

  await show.say(q.answers[0].synonyms[0]);
  await expect(show.tv.locator('.tile.open')).toHaveCount(3);
  const bank = q.answers[0].points + q.answers[1].points + q.answers[2].points;
  await expect(show.tv.locator('.bank-value')).toHaveText(String(bank));
  await expect(show.host.getByTestId('score-1')).toHaveText('0');

  await show.key('x');
  await expect(show.tv.locator('.big-x')).toBeVisible();
  await show.key('x', 'x');
  await expect(show.tv.locator('.strike-mark.lit')).toHaveCount(3);
  const beforeSteal = await show.state();
  await expect(show.host.getByRole('button', { name: /^Wrong/ })).toBeDisabled();
  await show.key('4', 'x');
  expect((await show.state()).round).toEqual(beforeSteal.round);
  await show.key('s');
  await expect(show.tv.getByText('Chance to steal')).toBeVisible();
  await show.key('4');
  await expect(show.host.getByTestId('score-0')).toHaveText(String(bank));
  await expect(show.tv.locator('.podium.team-a .podium-score')).toHaveText(String(bank), { timeout: 6000 });
  await show.key('r');
  await expect(show.tv.locator('.tile.open')).toHaveCount(q.answers.length);
});

test('a face-off buzz is unavailable until the question is on the TV', async ({ context, page }) => {
  const show = await Show.open(context, page);
  await show.key('n', 'n', 'n', 'n');
  await expect(show.host.getByTestId('next')).toContainText('Show the question and start the face-off');
  await expect(show.host.getByRole('button', { name: /buzzed/ })).toHaveCount(0);
  await expect(show.tv.locator('.question')).toHaveCount(0);
  const before = await show.state();
  await show.key('a', 'b', ' ');
  expect((await show.state()).round).toEqual(before.round);
  await expect(show.host.getByRole('button', { name: /Start/ }).last()).toBeDisabled();
  await show.key('n');
  await expect(show.tv.locator('.question')).toHaveText((await show.question()).question);
  await expect(show.tv.locator('.tile:not(.blank)')).toHaveCount((await show.question()).answers.length);
  await expect(show.host.getByRole('status')).toContainText('Choose who buzzed above');
  await show.host.getByRole('button', { name: /buzzed/ }).first().click();
  expect((await show.state()).round!.faceoff.step).toBe('first');
  await show.host.getByRole('button', { name: 'Reveal answer 1' }).click();
  await expect(show.host.getByTestId('prompt')).toContainText('wins the face-off');
  await expect(show.host.getByRole('status')).toContainText('Choose Play or Pass above');
  await show.play();
  await show.key('2');
  await expect(show.tv.locator('.tile.open')).toHaveCount(2);
  await expect(show.tv.locator('.podium.team-a.active')).toBeVisible();
});

test('the nearby undo reverses a buzz, wrong answers and the third strike', async ({ context, page }) => {
  const show = await Show.open(context, page);
  await show.toFaceoff();
  await show.host.getByRole('button', { name: /buzzed/ }).first().click();
  await show.host.getByRole('button', { name: /Cancel buzz/ }).click();
  await expect(show.host.getByTestId('prompt')).toContainText('Read the question aloud');
  await show.host.getByRole('button', { name: /buzzed/ }).first().click();
  await show.key('1');
  await show.play();

  await show.host.getByRole('button', { name: /^Wrong/ }).click();
  await expect(show.host.getByTestId('strikes')).toHaveAttribute('data-count', '1');
  await show.host.getByRole('button', { name: /Undo wrong/ }).click();
  await expect(show.tv.locator('.strike-mark.lit')).toHaveCount(0);
  await show.host.getByRole('button', { name: /^Redo/ }).click();
  await expect(show.tv.locator('.strike-mark.lit')).toHaveCount(1);
  await show.host.getByRole('button', { name: /Undo last/ }).click();
  await expect(show.host.getByTestId('strikes')).toHaveAttribute('data-count', '0');

  await show.key('x', 'x', 'x');
  await expect(show.host.getByTestId('strikes')).toHaveAttribute('data-count', '3');
  await show.host.getByRole('button', { name: /Undo wrong/ }).click();
  await expect(show.host.getByTestId('strikes')).toHaveAttribute('data-count', '2');
});

test('an orphan TV says it is disconnected and reconnects to a host on the same origin', async ({ context, page }) => {
  await page.goto('/#tv');
  await expect(page.getByRole('status')).toContainText('Waiting for the host panel', { timeout: 7000 });
  const host = await context.newPage();
  await host.goto('/');
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(host.getByRole('button', { name: 'TV connected' })).toBeVisible();
});

test('the TV never receives hidden answers', async ({ context, page }) => {
  const show = await Show.open(context, page);
  await show.toFaceoff();
  await show.key('a', '2');
  await expect(show.tv.locator('.tile.open')).toHaveCount(1);
  const q = await show.question();
  const contents = await show.tvContents();
  for (const [i, a] of q.answers.entries()) {
    // Whole words, so “Tea” is not found in “Team”.
    const word = new RegExp(`(?<![A-Za-z])${a.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`);
    if (i !== 1) expect(contents).not.toMatch(word);
  }
  const scripts = await show.tv.evaluate(async () => {
    const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.endsWith('.js'));
    return Promise.all(urls.map((u) => fetch(u).then((r) => r.text())));
  });
  expect(scripts.length).toBeGreaterThan(1);
  expect(scripts.join('')).not.toContain('forget to pack');
  await expect(show.tv.locator('button, input')).toHaveCount(0);
});

test('refreshing either window loses nothing', async ({ context, page }) => {
  const show = await Show.open(context, page);
  await show.toFaceoff();
  await show.key('a', '1');
  await show.play();
  await show.key('2', 'x');
  const before = (await show.state()).round;

  await show.tv.reload();
  await expect(show.tv.locator('.tile.open')).toHaveCount(2);
  await expect(show.tv.locator('.strike-mark.lit')).toHaveCount(1);
  await expect(show.tv.locator('.big-x')).toHaveCount(0);

  await show.host.reload();
  await expect(show.host.getByTestId('strikes')).toHaveAttribute('data-count', '1');
  expect((await show.state()).round).toEqual(before);
  await expect(show.host.getByText('TV connected')).toBeVisible();
  await show.key('u');
  await expect(show.tv.locator('.strike-mark.lit')).toHaveCount(0);
  await show.key('y', '3');
  await expect(show.tv.locator('.tile.open')).toHaveCount(3);
});

test('the clock survives a refresh, pauses, and runs out', async ({ context, page }) => {
  const show = await Show.open(context, page, async (host) => {
    const answer = host.getByLabel('Each answer');
    await answer.fill('6');
    await answer.press('Enter');
  });
  await show.toFaceoff();
  await show.key('a', '1');
  await show.play();
  await show.key(' ');
  await expect(show.tv.getByRole('timer')).toBeVisible();
  await show.host.waitForTimeout(1200);
  await show.host.reload();
  await expect(show.host.getByTestId('host-timer')).toHaveText(/[345]/);
  await show.key('p');
  await expect(show.tv.getByText('We’ll be right back')).toBeVisible();
  const held = await show.host.getByTestId('host-timer').textContent();
  await show.host.waitForTimeout(1500);
  await expect(show.host.getByTestId('host-timer')).toHaveText(held!);
  await show.key('p');
  await expect(show.tv.getByText("Time's up")).toBeVisible({ timeout: 8000 });
});

test('skip, undo, score fixes and keys pressed on the TV window', async ({ context, page }) => {
  const show = await Show.open(context, page);
  await show.toFaceoff();
  const first = (await show.question()).id;
  await show.host.getByRole('button', { name: 'Skip question' }).click();
  expect((await show.question()).id).not.toBe(first);
  await show.key('n');
  await expect(show.tv.locator('.question')).toHaveText((await show.question()).question);
  await show.host.getByRole('button', { name: 'Team Blue plus 5' }).click();
  await expect(show.host.getByTestId('score-0')).toHaveText('5');
  await show.tv.bringToFront();
  await show.tv.keyboard.press('b');
  await expect(show.host.getByTestId('prompt')).toContainText('Team Rose');
  await show.host.getByRole('button', { name: 'Reset game' }).click();
  await show.host.getByRole('dialog').getByRole('button', { name: 'Reset game' }).click();
  await expect(show.host.getByTestId('score-0')).toHaveText('0');
  await show.key('u');
  await expect(show.host.getByTestId('score-0')).toHaveText('5');
});

test('a full game through a winning finale, with a duplicate answer', async ({ context, page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const show = await Show.open(context, page, async (host) => {
    await oneRound(host);
    // Out of reach for the first player alone, whichever questions are drawn.
    await host.getByLabel('Points to win').fill('250');
    await host.getByLabel('Points to win').press('Enter');
  });
  await show.toFaceoff();
  await show.key('a', '1');
  await show.play();
  await show.clear();
  await expect(show.tv.locator('.sash.win')).toBeVisible();
  await show.key('n');
  await expect(show.tv.getByText('Your winners')).toBeVisible();
  await show.key('n', 'n', 'n');
  await expect(show.tv.locator('.finale-question')).toBeVisible();
  await show.host.getByLabel("Player's answer").press('Enter'); // pass, then come back
  expect((await show.state()).finale!.current).toBe(1);
  for (let i = 0; i < 5; i++) await show.finaleAnswer(0);
  await show.key('n');
  await show.key(...Array(10).fill('n'));
  await expect(show.tv.locator('.fcell.s2')).toHaveCount(5);
  await show.key('n', 'n');
  await expect(show.tv.locator('.finale-question')).toBeVisible();
  await show.finaleAnswer(0);
  await expect(show.tv.getByText('That answer is taken')).toBeVisible();
  for (let i = 0; i < 5; i++) await show.finaleAnswer(1);
  await show.key('n');
  for (let i = 0; i < 10 && (await show.state()).finale!.step !== 'result'; i++) await show.key('n');
  expect((await show.state()).finale!.won).toBe(true);
  await expect(show.tv.getByText('They did it!')).toBeVisible();
  await show.key('n');
  await expect(show.tv.getByText('Lightning Finale champions')).toBeVisible();
  expect(errors).toEqual([]);
});

test('finale time runs out and the team falls short', async ({ context, page }) => {
  const show = await Show.open(context, page, async (host) => {
    await oneRound(host);
    for (const label of ['First player', 'Second player']) {
      await host.getByLabel(label).fill('5');
      await host.getByLabel(label).press('Enter');
    }
  });
  await show.toFaceoff();
  await show.key('b', '1');
  await show.play();
  await show.clear();
  await show.key('n', 'n', 'n', 'n');
  await show.finaleAnswer(0);
  await expect(show.host.getByTestId('prompt')).toHaveText('Check the matches', { timeout: 9000 });
  await show.key('n', ...Array(10).fill('n'), 'n', 'n');
  await expect(show.host.getByTestId('prompt')).toHaveText('Check the matches', { timeout: 9000 });
  await show.key('n', ...Array(10).fill('n'), 'n');
  await expect(show.tv.locator('.need')).toContainText('short');
  expect((await show.state()).finale!.won).toBe(false);
});

test('a tie goes to sudden death on a one-tile board', async ({ context, page }) => {
  const show = await Show.open(context, page, oneRound);
  await show.toFaceoff();
  await show.host.getByRole('button', { name: 'End round, no points' }).click();
  await show.host.getByRole('button', { name: 'End round', exact: true }).click();
  await show.key('r', 'n', 'n', 'n');
  await expect(show.tv.locator('.tiles.solo .tile')).toHaveCount(1);
  await show.key('a', 'x', '1');
  await expect(show.tv.getByText('Team Rose wins it!')).toBeVisible();
  await show.key('n');
  await expect(show.tv.locator('.winner .headline')).toHaveText('Team Rose');
});

test('a second host window takes over cleanly', async ({ context, page }) => {
  const show = await Show.open(context, page);
  await show.toFaceoff();
  const second = await context.newPage();
  await second.goto('/');
  await expect(page.getByText('The host panel is open in another window')).toBeVisible();
  await second.keyboard.press('a');
  await expect(second.getByTestId('prompt')).toContainText('answers for Team Blue');
});

test('the host has a live preview without a false TV connection and can rename a team', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start the show' }).click();
  const preview = page.frameLocator('iframe[title="Live audience preview"]');
  await expect(preview.getByText('Survey Showdown')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Audience Display' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit name for Team Blue' }).click();
  await page.getByRole('textbox', { name: 'New name for Team Blue' }).fill('Temple Titans');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.keyboard.press('n');
  await page.keyboard.press('n');
  await expect(preview.getByText('Temple Titans')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Audience Display' })).toBeVisible();
});

test('the audience stage fills 1080p and 4K widescreen viewports', async ({ context, page }) => {
  const show = await Show.open(context, page);
  for (const [width, height] of [[1920, 1080], [3840, 2160]]) {
    await show.tv.setViewportSize({ width, height });
    await expect.poll(async () => show.tv.locator('.stage').evaluate((stage) => {
      const box = stage.getBoundingClientRect();
      return [Math.round(box.width), Math.round(box.height), Math.round(box.left), Math.round(box.top)];
    })).toEqual([width, height, 0, 0]);
  }
});

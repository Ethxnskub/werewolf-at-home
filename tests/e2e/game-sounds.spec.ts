import { expect, test, type Page } from '@playwright/test';
import { table } from './table';

interface Heard {
  seconds: number;
  at: number;
}

/** The last of the sounds is here. They load by themselves, so this may already be the case. */
async function soundsLoaded(page: Page): Promise<void> {
  await page.waitForFunction(() => performance.getEntriesByType('resource').some(({ name }) => name.endsWith('/wolves.mp3')));
  await page.waitForTimeout(400);
}

/** Notes when each sound is set to start, and when the curtain between two scenes appears. */
async function listen(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log = { sounds: [] as Heard[], curtains: [] as number[] };
    Object.assign(window, { log });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
      const wait = Math.max(0, when - this.context.currentTime) * 1000;
      log.sounds.push({ seconds: this.buffer?.duration ?? 0, at: performance.now() + wait });
      return start.call(this, when, ...rest);
    };
    new MutationObserver((changes) => {
      for (const { addedNodes } of changes) {
        addedNodes.forEach((node) => node instanceof Element && node.matches('.curtain') && log.curtains.push(performance.now()));
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
}

type Log = { sounds: Heard[]; curtains: number[] };
const logOf = (page: Page) => page.evaluate(() => (window as unknown as { log: Log }).log);
const clear = (page: Page) => page.evaluate(() => Object.assign((window as unknown as { log: Log }).log, { sounds: [], curtains: [] }));

test('the day breaks on every screen at once, with a sound', async ({ browser, request }) => {
  const { moderate, openHost, openSeat } = await table(request, ['Ada', 'Ben', 'Cora', 'Dex', 'Eli', 'Fay']);
  await moderate('game.start', { roleCounts: { werewolf: 1, villager: 5 } });
  let { phase } = await moderate('game.beginNight');
  while (phase === 'NIGHT') ({ phase } = await moderate('night.next'));

  const host = await openHost(browser);
  const screens = [host, await openSeat(browser, 1), await openSeat(browser, 2)];
  for (const page of screens) {
    // Browsers stay silent until the first tap, and the sounds need a moment to load.
    await page.mouse.click(2, 300);
    await soundsLoaded(page);
    await listen(page);
    await clear(page);
  }
  await moderate('night.confirm');
  // Every screen is in this one browser, so their clocks agree once their start is added.
  const moments: number[] = [];
  for (const page of screens) {
    await expect(page.locator('.curtain')).toBeVisible();
    const { sounds, curtains } = await logOf(page);
    expect(sounds).toHaveLength(1);
    expect(Math.abs(sounds[0]!.at - curtains[0]!)).toBeLessThan(150);
    moments.push(curtains[0]! + (await page.evaluate(() => performance.timeOrigin)));
  }
  expect(Math.max(...moments) - Math.min(...moments)).toBeLessThan(300);
  for (const page of screens) await page.context().close();
});

test('the moderator hears the night fall together with its curtain', async ({ browser, request }) => {
  const { seats, as, playToDay, openHost } = await table(request, ['Ada', 'Ben', 'Cora', 'Dex', 'Eli', 'Fay']);
  await playToDay(['werewolf', 'villager', 'villager', 'villager', 'villager', 'villager']);
  const host = await openHost(browser);
  await expect(host.getByRole('heading', { name: 'Day 1' })).toBeVisible();
  // Browsers stay silent until the first tap, and the sounds need a moment to load.
  await host.getByRole('button', { name: '+1 min' }).click();
  await soundsLoaded(host);
  await listen(host);

  await as(1, 'nomination.make', { nomineeId: seats[2]!.playerId });
  await as(3, 'nomination.second');
  for (const seat of [0, 1, 3, 4]) await as(seat, 'vote.cast', { choice: 'die' });
  await expect(host.getByText('4 of 6 voted')).toBeVisible();
  await host.waitForTimeout(1200);
  await host.evaluate(() => ((window as unknown as { log: { sounds: Heard[] } }).log.sounds.length = 0));
  await host.getByRole('button', { name: 'Resolve vote' }).click();
  await expect(host.locator('.curtain')).toBeVisible();

  const { sounds, curtains } = await host.evaluate(() => (window as unknown as { log: { sounds: Heard[]; curtains: number[] } }).log);
  // The death, then the night, both while the curtain falls.
  expect(sounds).toHaveLength(2);
  for (const { at } of sounds) expect(Math.abs(at - curtains[0]!)).toBeLessThan(700);
  await host.context().close();
});

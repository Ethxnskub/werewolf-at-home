import { expect, test, type Page } from '@playwright/test';
import { table } from './table';

interface Heard {
  seconds: number;
  at: number;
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

test('the moderator hears the night fall together with its curtain', async ({ browser, request }) => {
  const { seats, as, playToDay, openHost } = await table(request, ['Ada', 'Ben', 'Cora', 'Dex', 'Eli', 'Fay']);
  await playToDay(['werewolf', 'villager', 'villager', 'villager', 'villager', 'villager']);
  const host = await openHost(browser);
  await expect(host.getByRole('heading', { name: 'Day 1' })).toBeVisible();
  // Browsers stay silent until the first tap, and the sounds need a moment to load.
  await host.getByRole('button', { name: '+1 min' }).click();
  await host.waitForResponse(/wolves\.mp3/);
  await host.waitForTimeout(500);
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

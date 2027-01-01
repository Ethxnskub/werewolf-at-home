import { expect, test, type Page } from '@playwright/test';
import { phone, table } from './table';

const names = ['Ada', 'Ben', 'Cora', 'Dex', 'Eli', 'Fay'];

/** Draws a finger down the screen, in steps of 16 ms by its own clock: a busy computer must not make it slower. */
async function pull(page: Page, from: { x: number; y: number }, way: number, steps: number, rest = 120): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const began = Date.now();
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', after: number, y?: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: y === undefined ? [] : [{ x: from.x, y }],
      timestamp: (began + after) / 1000,
    });
  await send('touchStart', 0, from.y);
  for (let step = 1; step <= steps; step += 1) {
    await send('touchMove', step * 16, from.y + (way * step) / steps);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(rest);
  await send('touchEnd', steps * 16 + 8 + rest);
}

const sheet = (page: Page) => page.getByRole('dialog');
const top = async (page: Page) => (await sheet(page).boundingBox())!.y;

test('on a phone a window is a sheet that a finger can pull away', async ({ browser, request }) => {
  const { moderate, openSeat } = await table(request, names);
  await moderate('game.start', { roleCounts: { werewolf: 2, seer: 1, villager: 3 } });
  const page = await openSeat(browser, 2);
  await expect(sheet(page)).toBeVisible();
  // It slides in, and is only worth measuring once it stands still.
  await sheet(page).evaluate((panel) => Promise.all(panel.getAnimations().map(({ finished }) => finished)));
  const box = (await sheet(page).boundingBox())!;
  expect(Math.round(box.x)).toBe(0);
  expect(Math.round(box.width)).toBe(phone.viewport.width);
  expect(Math.round(box.y + box.height)).toBe(phone.viewport.height);

  // A role card that nobody has looked at yet gives way a little and comes back.
  const grip = { x: 195, y: box.y + 20 };
  await pull(page, grip, 420, 8, 0);
  await page.waitForTimeout(500);
  expect(Math.round(await top(page))).toBe(Math.round(box.y));

  await page.getByRole('button', { name: 'See my role card' }).click();
  await page.getByRole('button', { name: 'Tap to reveal your role' }).click();
  await page.waitForTimeout(900);
  const start = await top(page);
  const hold = { x: 195, y: start + 20 };
  // A short pull springs back, a long one hides the card.
  await pull(page, hold, 60, 6);
  await page.waitForTimeout(500);
  expect(Math.round(await top(page))).toBe(Math.round(start));
  await pull(page, hold, 380, 14);
  await expect(sheet(page)).toHaveCount(0);

  // The guide is long: a finger scrolls it, and pulls the sheet only from its top.
  await page.getByRole('button', { name: 'How to play' }).click();
  await page.waitForTimeout(600);
  const body = page.locator('.nw-modal-body');
  await body.evaluate((element) => element.scrollTo(0, 200));
  await pull(page, { x: 195, y: 500 }, 120, 10);
  await expect(sheet(page)).toBeVisible();
  await body.evaluate((element) => element.scrollTo(0, 0));
  // A flick is enough, however short.
  await pull(page, { x: 195, y: (await top(page)) + 20 }, 110, 4, 0);
  await expect(sheet(page)).toHaveCount(0);
  await page.context().close();
});

test('on a tablet the same window stays in the middle', async ({ browser, request }) => {
  const { openSeat } = await table(request, names);
  const page = await openSeat(browser, 0, { viewport: { width: 820, height: 1100 }, hasTouch: true });
  await page.getByRole('button', { name: 'Change your name' }).click();
  await page.waitForTimeout(500);
  const box = (await sheet(page).boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 410)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - 550)).toBeLessThan(2);
  await page.context().close();
});

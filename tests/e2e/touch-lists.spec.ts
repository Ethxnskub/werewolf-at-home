import { expect, test, type Page } from '@playwright/test';
import { phone, table } from './table';

const names = ['Ada', 'Ben', 'Cora', 'Dex', 'Eve', 'Fay'];

/** A finger that goes down, moves in steps and is lifted, as the screen of a phone reports it. */
async function finger(page: Page) {
  const client = await page.context().newCDPSession(page);
  const send = (type: string, at?: { x: number; y: number }) => client.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: at ? [at] : [] });
  return {
    down: (at: { x: number; y: number }) => send('touchStart', at),
    move: async (from: { x: number; y: number }, to: { x: number; y: number }, steps = 12) => {
      for (let step = 1; step <= steps; step += 1) await send('touchMove', { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps });
    },
    up: () => send('touchEnd'),
  };
}

test('the moderator drags players to other seats with a finger', async ({ browser, request }) => {
  const { as, openHost } = await table(request, names);
  const host = await openHost(browser, phone);
  const seats = host.locator('.nw-roster-name');
  const order = async () => (await as(0, 'client.sync') as unknown as { players: Array<{ name: string; seatNo: number }> }).players.sort((a, b) => a.seatNo - b.seatNo).map(({ name }) => name);
  const handle = (name: string) => host.getByRole('button', { name: `Move ${name}.` });
  const centre = async (name: string) => {
    const box = (await handle(name).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await handle('Ada').scrollIntoViewIfNeeded();
  await host.evaluate(() => document.querySelector('.nw-roster')!.scrollIntoView({ block: 'start' }));
  const touch = await finger(host);

  // The icon for who is here sits in the middle of its round badge, without the word it stands for.
  const off = await host.locator('.nw-roster-status').evaluateAll((badges) =>
    badges.map((badge) => {
      const [round, icon] = [badge, badge.querySelector('.icon, .nw-roster-dot')!].map((element) => element.getBoundingClientRect());
      return Math.max(Math.abs(icon!.left + icon!.right - round!.left - round!.right), Math.abs(icon!.top + icon!.bottom - round!.top - round!.bottom)) / 2;
    })
  );
  expect(Math.max(...off)).toBeLessThan(0.3);

  // The others make room while the finger is still down, and the page stays where it is.
  const [from, to] = [await centre('Ada'), await centre('Cora')];
  const scrolled = await host.evaluate(() => window.scrollY);
  await touch.down(from);
  await touch.move(from, { x: from.x, y: to.y + 6 });
  await expect(host.locator('.nw-roster-item[data-dragging]')).toContainText('Ada');
  await expect.poll(async () => (await host.locator('.nw-roster-item', { hasText: 'Ben' }).boundingBox())!.y).toBeLessThan(from.y);
  expect(await host.evaluate(() => window.scrollY)).toBe(scrolled);
  await touch.up();
  await expect(seats).toHaveText(['Ben', 'Cora', 'Ada', 'Dex', 'Eve', 'Fay']);
  await expect.poll(order).toEqual(['Ben', 'Cora', 'Ada', 'Dex', 'Eve', 'Fay']);
  await expect(host.locator('.nw-roster-item[data-dragging]')).toHaveCount(0);
  expect(await host.locator('.nw-roster-item').evaluateAll((items) => items.some((item) => (item as HTMLElement).style.transform !== ''))).toBe(false);

  // A tap alone moves nobody. A keyboard does it with its arrow keys.
  await handle('Ben').tap();
  await expect(seats.first()).toHaveText('Ben');
  await handle('Ben').press('ArrowDown');
  await expect(seats.nth(1)).toHaveText('Ben');
  await handle('Fay').focus();
  await host.keyboard.press('ArrowUp');
  await expect(seats.nth(4)).toHaveText('Fay');
  await expect(host.getByText('Fay, seat 5 of 6')).toBeAttached();
  await expect.poll(order).toEqual(['Cora', 'Ben', 'Ada', 'Dex', 'Fay', 'Eve']);
  await host.context().close();
});

test('new messages wait for whoever is reading older ones', async ({ browser, request }) => {
  const { as, openSeat } = await table(request, names);
  for (let count = 1; count <= 14; count += 1) await as(1 + (count % 5), 'chat.send', { channel: 'all', text: `Message ${count}` });
  const ada = await openSeat(browser, 0);
  const list = ada.getByRole('list', { name: 'Messages' });
  await ada.getByPlaceholder('Message everyone').scrollIntoViewIfNeeded();
  await expect(ada.getByText('Message 14')).toBeInViewport();
  const fromEnd = () => list.evaluate((box) => Math.round(box.scrollHeight - box.scrollTop - box.clientHeight));
  expect(await fromEnd()).toBeLessThan(4);
  await expect(ada.locator('.chat-newest')).toHaveCount(0);

  await list.evaluate((box) => box.scrollTo(0, 0));
  await expect(ada.getByRole('button', { name: 'Newest' })).toBeVisible();
  await as(5, 'chat.send', { channel: 'all', text: 'Did you see that?' });
  await as(1, 'chat.send', { channel: 'all', text: 'See what?' });
  const waiting = ada.getByRole('button', { name: '2 new messages' });
  await expect(waiting).toBeVisible({ timeout: 10_000 });
  expect(await list.evaluate((box) => box.scrollTop)).toBe(0);
  await waiting.click();
  await expect(ada.getByText('See what?')).toBeInViewport();
  await expect(ada.locator('.chat-newest')).toHaveCount(0);

  // At the end they follow by themselves, and so do your own from anywhere.
  await as(2, 'chat.send', { channel: 'all', text: 'Nothing' });
  await expect(ada.getByText('Nothing')).toBeInViewport({ timeout: 10_000 });
  await list.evaluate((box) => box.scrollTo(0, 0));
  await ada.getByPlaceholder('Message everyone').fill('I was away');
  await ada.getByRole('button', { name: 'Send' }).click();
  await expect(ada.getByText('I was away')).toBeInViewport();
  await ada.context().close();
});

test('the best three stand on a podium, and awards have a medal each', async ({ browser, request }) => {
  const { as, seats, moderate, playToDay, openSeat } = await table(request, names);
  await playToDay(['werewolf', 'villager', 'villager', 'seer', 'villager', 'villager']);
  await as(0, 'nomination.make', { nomineeId: seats[1]!.playerId });
  await as(2, 'nomination.second');
  for (const seat of [0, 1, 2, 3, 4, 5]) await as(seat, 'vote.cast', { choice: seat === 1 ? 'live' : 'die' });
  await moderate('moderator.override', { action: 'endGame', winner: 'village' });
  const ben = await openSeat(browser, 1);
  await ben.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
  const awards = ben.getByRole('region', { name: 'Awards' });
  await expect(awards.getByRole('listitem').filter({ hasText: 'First to fall' })).toContainText('BenThe first to leave the gameYou');
  await ben.getByRole('button', { name: 'Leaderboard' }).click();
  const board = ben.getByRole('dialog', { name: 'Leaderboard' });
  await expect(board.locator('.podium-place')).toHaveCount(3);
  await expect(board.locator('.podium-place').first()).toContainText(/1\d* wins?/);
  await expect(board.locator('.stats-row .seat').first()).toHaveText('4');
  await ben.context().close();
});

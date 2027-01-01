import { expect, test, type Page } from '@playwright/test';
import { MODERATOR_PASSWORD } from '../moderatorPassword';

const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

/** A page wider than the screen makes phones push the fixed tab bar out of view. */
async function expectPageFits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone.viewport.width);
}

test('lobby shows whole names on the smallest phone', async ({ browser, request }) => {
  const auth = await request.post('/api/moderator/auth', { data: { password: MODERATOR_PASSWORD } });
  const { token } = (await auth.json()) as { token: string };
  const created = await request.post('/api/rooms', {
    headers: { 'x-moderator-session': token },
    data: { revealOnDeath: true, amuletOn: false },
  });
  const room = (await created.json()) as { code: string };
  for (const name of ['Finn', 'Christopher', 'สมชายใจดี']) {
    expect((await request.post(`/api/rooms/${room.code}/join`, { data: { name } })).status()).toBe(201);
  }

  const context = await browser.newContext({ ...phone, viewport: { width: 320, height: 640 } });
  await context.addInitScript((session) => localStorage.setItem('moonlit.moderator.access', session), token);
  const host = await context.newPage();
  await host.goto(`/host/${room.code}`);
  await expect(host.locator('.nw-roster-name')).toHaveText(['Finn', 'Christopher', 'สมชายใจดี']);
  const names = await host.locator('.nw-roster-name').evaluateAll((all) =>
    all.map((name) => {
      const text = document.createRange();
      text.selectNodeContents(name);
      return { lines: text.getClientRects().length, cut: name.scrollWidth > name.clientWidth };
    })
  );
  expect(names).toEqual([1, 2, 3].map(() => ({ lines: 1, cut: false })));
  await context.close();
});

test('the back button closes what is open and never leaves the room', async ({ browser, request }) => {
  const auth = await request.post('/api/moderator/auth', { data: { password: MODERATOR_PASSWORD } });
  const { token } = (await auth.json()) as { token: string };
  const headers = { 'x-moderator-session': token };
  const { code } = (await (await request.post('/api/rooms', { headers, data: {} })).json()) as { code: string };
  const seats: unknown[] = [];
  for (const name of ['Ada', 'Ben', 'Cora', 'Dex', 'Eli']) {
    seats.push(await (await request.post(`/api/rooms/${code}/join`, { data: { name } })).json());
  }
  await request.post(`/api/rooms/${code}/action`, { headers, data: { event: 'game.start', payload: { roleCounts: { werewolf: 1, villager: 4 } } } });

  const context = await browser.newContext(phone);
  await context.addInitScript(([key, seat]) => localStorage.setItem(key!, seat!), [`moonlit.player.${code}`, JSON.stringify(seats[0])]);
  const page = await context.newPage();
  await page.goto(`/join/${code}`);
  // The card opens by itself when roles are dealt, and stays until it has been looked at.
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'See my role card' }).click();
  await dialog.getByRole('button', { name: 'Tap to reveal your role' }).click();
  await page.evaluate(() => history.back());
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(dialog).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(dialog).toBeHidden();
  await page.evaluate(() => history.back());
  await expect(page.getByRole('button', { name: 'How to play' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe(`/join/${code}`);
  await context.close();
});

test('moderator sets up and starts a game from a phone', async ({ browser, request }) => {
  const auth = await request.post('/api/moderator/auth', { data: { password: MODERATOR_PASSWORD } });
  const { token } = (await auth.json()) as { token: string };
  const created = await request.post('/api/rooms', {
    headers: { 'x-moderator-session': token },
    data: { revealOnDeath: true, amuletOn: false },
  });
  const room = (await created.json()) as { code: string };
  for (const name of ['Ada', 'Ben', 'Cora', 'Dex', 'Eli']) {
    expect((await request.post(`/api/rooms/${room.code}/join`, { data: { name } })).status()).toBe(201);
  }

  const context = await browser.newContext(phone);
  await context.addInitScript((session) => localStorage.setItem('moonlit.moderator.access', session), token);
  const host = await context.newPage();
  await host.goto(`/host/${room.code}`);
  const tabs = host.getByRole('navigation', { name: 'Lobby sections' });

  await tabs.getByRole('button', { name: /Roles/ }).click();
  await host.getByRole('button', { name: 'Classic 5' }).click();
  await expect(host.getByRole('button', { name: /Deal roles and start/ })).toBeEnabled();
  await expectPageFits(host);

  await tabs.getByRole('button', { name: 'Settings' }).click();
  await expect(host.getByRole('heading', { name: 'Room settings' })).toBeVisible();
  await expect(host.getByRole('heading', { name: 'Role setup' })).toBeHidden();
  await expectPageFits(host);

  await tabs.getByRole('button', { name: /Roles/ }).click();
  await host.getByRole('button', { name: /Deal roles and start/ }).click();
  const console = host.getByRole('navigation', { name: 'Console sections' });
  await expect(console).toBeVisible({ timeout: 10_000 });
  await host.getByRole('button', { name: 'Start the night now' }).click();
  await host.getByRole('button', { name: 'Start without them?' }).click();
  await expect(host.getByRole('heading', { name: 'Night 1' })).toBeVisible({ timeout: 10_000 });
  await expectPageFits(host);

  await console.getByRole('button', { name: /Players/ }).click();
  await expect(host.getByRole('button', { name: 'Actions for Ada' })).toBeVisible();
  await expect(host.getByRole('heading', { name: 'Night 1' })).toBeHidden();
  await context.close();
});

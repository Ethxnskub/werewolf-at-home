import { expect, test, type Page } from '@playwright/test';

const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

/** A page wider than the screen makes phones push the fixed tab bar out of view. */
async function expectPageFits(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(phone.viewport.width);
}

test('lobby shows whole names on the smallest phone', async ({ browser, request }) => {
  const auth = await request.post('/api/moderator/auth', { data: { password: 'ModeratorNut' } });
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

test('moderator sets up and starts a game from a phone', async ({ browser, request }) => {
  const auth = await request.post('/api/moderator/auth', { data: { password: 'ModeratorNut' } });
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

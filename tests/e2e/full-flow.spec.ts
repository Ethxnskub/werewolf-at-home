import { expect, test, type Page } from '@playwright/test';

async function unlockModerator(request: import('@playwright/test').APIRequestContext): Promise<string> {
  const response = await request.post('/api/moderator/auth', { data: { password: 'ModeratorNut' } });
  expect(response.ok()).toBeTruthy();
  const body = (await response.json()) as { token: string };
  return body.token;
}

async function joinAs(page: Page, code: string, name: string) {
  await page.goto('/join');
  await page.fill('#join-code', code);
  await page.fill('#join-name', name);
  await page.getByRole('button', { name: 'Enter the village' }).click();
  await expect(page.getByText(/Lobby|Waiting|room/i).first()).toBeVisible();
}

test('host creates a room, players join, spectator watches and refreshes keep state', async ({ request, browser }) => {
  const token = await unlockModerator(request);
  const created = await request.post('/api/rooms', {
    headers: { 'x-moderator-session': token },
    data: { revealOnDeath: true, amuletOn: false },
  });
  expect(created.ok()).toBeTruthy();
  const room = (await created.json()) as { code: string };

  const hostContext = await browser.newContext();
  const host = await hostContext.newPage();
  await host.goto(`/host/${room.code}`);
  await host.getByRole('button', { name: 'Moderator access' }).click();
  await host.fill('#moderator-password-host', 'ModeratorNut');
  await host.getByRole('button', { name: 'Unlock console' }).click();
  await expect(host.getByText(room.code).first()).toBeVisible();

  const players: Page[] = [];
  for (const name of ['Ada', 'Ben', 'Cora', 'Dex', 'Eli']) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await joinAs(page, room.code, name);
    players.push(page);
  }

  await host.getByRole('button', { name: 'Fill remaining with Villagers' }).click();
  await host.getByRole('button', { name: /Deal roles and start/ }).click();
  await expect(host.getByText(/Night 1|Deal roles|Roles/i).first()).toBeVisible({ timeout: 15_000 });

  await players[0]!.reload();
  await expect(players[0]!.locator('body')).toContainText(/role|Reveal|tap/i, { timeout: 15_000 });

  const watcherContext = await browser.newContext();
  const watcher = await watcherContext.newPage();
  await watcher.goto('/join');
  await watcher.fill('#join-code', room.code);
  await watcher.fill('#join-name', 'Watcher');
  await watcher.getByRole('button', { name: 'Enter the village' }).click();
  await expect(watcher.getByText(/already started/i)).toBeVisible({ timeout: 15_000 });
  await watcher.getByRole('button', { name: /Watch as spectator/ }).click();
  await expect(watcher).toHaveURL(new RegExp(`/watch/${room.code}$`));
  await expect(watcher.getByText('Spectating')).toBeVisible({ timeout: 15_000 });

  await watcher.reload();
  await expect(watcher.getByText('Spectating')).toBeVisible({ timeout: 15_000 });

  await host.reload();
  await expect(host.getByText(room.code).first()).toBeVisible({ timeout: 15_000 });
});

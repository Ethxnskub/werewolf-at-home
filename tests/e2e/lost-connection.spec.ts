import { expect, test } from '@playwright/test';
import { phone, table } from './table';

test('everyone sees who lost the connection, and a phone that lost its seat sits down again', async ({ browser, request }) => {
  test.setTimeout(60_000);
  const { code, seats, moderate, openHost, openSeat } = await table(request, ['Ada', 'Ben', 'Cora', 'Dex', 'Eli']);
  const host = await openHost(browser, phone);
  const here = await openSeat(browser, 0);
  // The rest of the table is there too, or it would look as if the Wi-Fi was gone.
  const rest = setInterval(() => {
    for (const { token } of seats.slice(2)) void request.get(`/api/rooms/${code}/state`, { headers: { 'x-player-token': token } }).catch(() => undefined);
  }, 3000);
  const ben = await openSeat(browser, 1);
  await expect(ben.getByText("You're in, Ben")).toBeVisible();
  await ben.context().setOffline(true);
  await expect(ben.getByText('Connection lost. Reconnecting…')).toBeVisible({ timeout: 15_000 });
  for (const page of [host, here]) {
    await expect(page.getByRole('region', { name: 'Lost connection' }).getByText(/^Ben\s+0[23]:\d\d$/)).toBeVisible({ timeout: 25_000 });
  }
  clearInterval(rest);
  await ben.context().setOffline(false);
  await expect(host.getByRole('region', { name: 'Lost connection' }).getByText('Ben')).toHaveCount(0, { timeout: 15_000 });

  // Three minutes would be long for a test, so the seat goes at once, and the server's answer says why.
  await moderate('player.kick', { playerId: seats[1]!.playerId });
  await ben.route(`**/api/rooms/${code}/state`, async (route) => {
    const response = await route.fetch();
    if (response.status() !== 403) return route.fulfill({ response });
    return route.fulfill({ response, json: { error: 'player_removed', lost: true } });
  });
  await expect(ben.getByText('You were away, so you have a new seat now.')).toBeVisible({ timeout: 15_000 });
  await expect(ben.getByText('Seat 5.')).toBeVisible();

  // Once a game has gone on without them there is no seat, and the way on is to watch.
  await ben.route(`**/api/rooms/${code}/join`, (route) => route.fulfill({ status: 409, json: { error: 'already_started' } }));
  await moderate('player.kick', { playerId: await ben.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as { playerId: string }).playerId, `moonlit.player.${code}`) });
  await expect(ben.getByRole('heading', { name: 'You were away too long' })).toBeVisible();
  await expect(ben.getByRole('button', { name: 'Watch the game' })).toBeVisible();
  const [brand, language] = await Promise.all([ben.locator('.status-head .brand-name').boundingBox(), ben.getByRole('group', { name: 'Language' }).boundingBox()]);
  expect(Math.abs(brand!.y + brand!.height / 2 - language!.y - language!.height / 2)).toBeLessThan(4);
  expect(language!.x).toBeGreaterThan(brand!.x + brand!.width);
  for (const page of [host, here, ben]) await page.context().close();
});

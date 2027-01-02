import { expect, test } from '@playwright/test';
import { phone, table } from './table';

test('a player who leaves during a game has no seat in it any more', async ({ browser, request }) => {
  const { playToDay, as, seats, openHost, openSeat } = await table(request, ['Ada', 'Ben', 'Cora', 'Dex', 'Eli', 'Fay', 'Gus']);
  await playToDay(['werewolf', 'villager', 'villager', 'seer', 'villager', 'villager', 'villager']);
  const host = await openHost(browser, phone);
  const here = await openSeat(browser, 0);
  const going = await openSeat(browser, 2);
  await expect(here.getByText('7 of 7 alive')).toBeVisible();
  await expect(host.getByRole('heading', { name: 'Day 1' })).toBeVisible();

  await going.getByRole('button', { name: 'Leave the room' }).click();
  const dialog = going.getByRole('dialog');
  await expect(dialog).toContainText('You are out of this game');
  await dialog.getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(going.getByRole('heading', { name: 'Join a game' })).toBeVisible();

  for (const page of [host, here]) await expect(page.getByText('Cora left the game')).toBeVisible();
  await expect(here.getByText('6 of 6 alive')).toBeVisible();
  await host.getByRole('button', { name: 'Players', exact: true }).click();
  await expect(host.getByTitle('Dex', { exact: true })).toBeVisible();
  await expect(host.getByTitle('Cora', { exact: true })).toHaveCount(0);

  // Their vote is not waited for, and the page they left does not open the game again.
  await as(0, 'nomination.make', { nomineeId: seats[1]!.playerId });
  await as(3, 'nomination.second');
  await expect(here.getByText('0 of 6 votes in')).toBeVisible();
  const knock = await request.get(`/api/rooms/${new URL(here.url()).pathname.split('/').pop()}/state`, { headers: { 'x-player-token': seats[2]!.token } });
  expect(knock.status()).toBe(403);
  for (const page of [host, here, going]) await page.context().close();
});

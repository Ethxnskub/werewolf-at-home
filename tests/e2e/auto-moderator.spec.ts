import { expect, test } from '@playwright/test';
import { phone, table } from './table';

interface Turn {
  phase: string;
  you: { ready: boolean };
  nightPrompt: { kind: string; identify: boolean; submitted: boolean; legalTargets: Array<{ id: string }> } | null;
}

test('a game runs itself while the moderator plays along on the same phone', async ({ browser, request }) => {
  test.setTimeout(90_000);
  const { code, seats, as, moderate, openHost } = await table(request, ['Ada', 'Ben', 'Cora', 'Dex', 'Eve']);
  const page = await openHost(browser, { ...phone, reducedMotion: 'reduce' });
  page.setDefaultTimeout(8000);
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByText('Automatic moderator').click();
  await expect(page.getByText('Turn at night')).toBeVisible();

  // They take a seat, and find their way back to the console.
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await page.getByRole('button', { name: 'Join as a player' }).click();
  await page.getByRole('textbox', { name: 'Your name' }).fill('Mona');
  await page.getByRole('button', { name: 'Enter the village' }).click();
  await expect(page.getByText("You're in,")).toBeVisible();
  await page.getByRole('button', { name: 'Moderator console' }).click();
  await expect(page.getByText('You play as Mona')).toBeVisible();

  // Dealing opens their own card, and the console never shows one.
  await page.getByRole('navigation').getByRole('button', { name: 'Roles' }).click();
  await page.getByRole('button', { name: 'Classic 6' }).click();
  await page.getByRole('button', { name: 'Deal roles and start' }).click();
  await expect(page).toHaveURL(`/join/${code}`);
  await page.getByRole('button', { name: 'See my role card' }).click();
  await page.locator('.role-flip').click();
  await page.getByRole('button', { name: 'Hide and close' }).click();

  const look = async (seat: number) => {
    const answer = await request.get(`/api/rooms/${code}/state`, { headers: { 'x-player-token': seats[seat]!.token } });
    return ((await answer.json()) as { view: Turn }).view;
  };
  for (let seat = 0; seat < seats.length; seat += 1) await as(seat, 'player.ready');
  // Nobody is at the console from here on. Whoever is called chooses, and the rest happens.
  const called = new Set<string>();
  await expect
    .poll(
      async () => {
        for (let seat = 0; seat < seats.length; seat += 1) {
          const { nightPrompt: prompt } = await look(seat);
          if (!prompt || prompt.submitted) continue;
          called.add(prompt.kind);
          await as(seat, 'night.action', prompt.identify ? { choice: 'identify' } : { targetId: prompt.legalTargets[0]!.id });
        }
        const mine = page.locator('.pl-night-turn');
        if (await mine.getByRole('button', { name: 'Got it, close my eyes' }).isVisible()) await mine.getByRole('button', { name: 'Got it, close my eyes' }).click();
        else if (await mine.getByRole('radio').first().isVisible()) {
          await mine.getByRole('radio').first().click();
          await mine.getByRole('button', { name: /^Confirm/ }).click();
        }
        return (await look(0)).phase;
      },
      { timeout: 60_000, intervals: [700] }
    )
    .toBe('DAY');

  await page.getByRole('button', { name: 'Moderator console' }).click();
  await expect(page.getByRole('heading', { name: 'The game runs by itself' })).toBeVisible();
  const console = page.getByRole('main');
  await expect(console.getByRole('button', { name: 'Pause' })).toBeVisible();
  await expect(console.getByRole('button', { name: 'End day' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Players', exact: true }).click();
  await expect(console.getByText('Mona').first()).toBeVisible();
  for (const secret of ['Werewolf', 'Seer', 'Villager']) await expect(console.getByText(secret, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Undo' })).toHaveCount(0);

  // The server does not take such orders either.
  const order = await request.post(`/api/rooms/${code}/action`, {
    headers: { 'x-moderator-session': await page.evaluate(() => localStorage.getItem('moonlit.moderator.access')!) },
    data: { event: 'moderator.override', payload: { action: 'kill', playerId: seats[0]!.playerId } }
  });
  expect(((await order.json()) as { ack: unknown }).ack).toMatchObject({ ok: false, error: 'This game runs by itself.' });
  await moderate('day.pause', { paused: true });
  await page.context().close();
});

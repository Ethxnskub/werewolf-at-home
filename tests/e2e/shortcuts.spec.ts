import { expect, test } from '@playwright/test';
import { phone, table } from './table';

const names = ['Ada', 'Ben', 'Cora', 'Dex', 'Eve', 'Fay'];

test('a tap says what is said in every lobby', async ({ browser, request }) => {
  const { openSeat } = await table(request, names);
  const ada = await openSeat(browser, 0);
  const quick = ada.getByRole('group', { name: 'Quick replies' });
  await expect(quick.getByRole('button')).toHaveText(['Ready!', 'One minute', 'Who is missing?']);
  await quick.getByRole('button', { name: 'Ready!' }).click();
  await expect(ada.locator('.chat-text', { hasText: 'Ready!' })).toBeVisible();
  // Nobody has to say it twice, and someone who writes has other things to say.
  await expect(quick.getByRole('button')).toHaveText(['One minute', 'Who is missing?']);
  await ada.getByPlaceholder('Message everyone').fill('I');
  await expect(quick).toHaveCount(0);
  await ada.context().close();
});

test('the cards of the game explain themselves before and during it', async ({ browser, request }) => {
  const { moderate, openSeat } = await table(request, names);
  await moderate('game.start', { roleCounts: { werewolf: 1, seer: 1, villager: 4 } });
  const ada = await openSeat(browser, 0);
  const sheet = ada.getByRole('dialog');
  await expect(sheet.getByText('Tap a card to see what it does.')).toBeVisible();
  await sheet.getByRole('button', { name: /Seer/ }).click();
  await expect(sheet.getByText('Each night, learn whether one player is a Werewolf.')).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'See my role card' })).toBeInViewport();
  await sheet.getByRole('button', { name: /Seer/ }).click();
  await expect(sheet.getByText('Tap a card to see what it does.')).toBeVisible();

  await sheet.getByRole('button', { name: 'See my role card' }).click();
  await sheet.getByRole('tab', { name: 'How to play' }).click();
  const seer = sheet.getByRole('listitem').filter({ hasText: 'Seer' });
  await expect(seer.getByRole('img', { name: 'The card of the Seer' })).toHaveCount(0);
  await seer.getByRole('button').click();
  await expect(seer.getByRole('img', { name: 'The card of the Seer' })).toBeVisible();
  await ada.context().close();
});

test('the chat leaves the confirm button alone, and the votes to end a day add up', async ({ browser, request }) => {
  const { as, playToDay, openSeat } = await table(request, [...names, 'Gus', 'Hal', 'Ivo', 'Joy', 'Kim']);
  await playToDay(['werewolf', 'werewolf', 'seer', ...Array.from({ length: 8 }, () => 'villager')]);
  for (const seat of [1, 2]) await as(seat, 'day.voteEnd', { end: true });
  const ada = await openSeat(browser, 0);
  await ada.getByRole('radio', { name: 'Ben' }).click();
  const confirm = ada.getByRole('button', { name: 'Nominate Ben' });
  await expect(confirm).toBeInViewport();
  const [button, chat] = [(await confirm.boundingBox())!, (await ada.getByRole('button', { name: 'Chat', exact: true }).boundingBox())!];
  expect(chat.y + chat.height <= button.y || chat.x >= button.x + button.width).toBe(true);
  await expect(ada.locator('.vote-meter > span')).toHaveCount(6);
  await expect(ada.locator('.vote-meter > [data-on]')).toHaveCount(2);
  await ada.context().close();
});

test('the end of a game can be read in any order', async ({ browser, request }) => {
  const { as, seats, playToDay, openHost, openSeat, openWatcher } = await table(request, names);
  await playToDay(['werewolf', 'villager', 'villager', 'seer', 'villager', 'villager']);
  const watcher = await openWatcher(browser, 'Gus');
  await expect(watcher.getByText('Day 1')).toBeVisible();
  await as(1, 'nomination.make', { nomineeId: seats[0]!.playerId });
  await as(2, 'nomination.second');
  for (const seat of [0, 1, 2, 3, 4, 5]) await as(seat, 'vote.cast', { choice: seat === 0 ? 'live' : 'die' });
  const [host, player] = [await openHost(browser, phone), await openSeat(browser, 3)];
  await player.getByRole('dialog').getByRole('button', { name: 'Continue' }).click();
  for (const [page, parts] of [
    [player, ['Who was who', 'Story', 'Awards', 'Chat', 'Votes']],
    // Someone is watching who could join, so there is a next game to set up.
    [host, ['Who was who', 'Story', 'Awards', 'Next game', 'Chat', 'Timers', 'Log']],
  ] as const) {
    const nav = page.getByRole('navigation', { name: 'Parts of this page' });
    await expect(nav.getByRole('button')).toHaveText([...parts]);
    await nav.getByRole('button', { name: 'Awards' }).click();
    const awards = page.getByRole('region', { name: 'Awards' });
    await expect(awards.getByRole('heading', { name: 'Awards' })).toBeInViewport();
    await expect(nav.getByRole('button', { name: 'Awards' })).toHaveAttribute('aria-current', 'true');
    // The row stays on top, and the part that was asked for starts below it.
    await expect.poll(async () => Math.round((await awards.boundingBox())!.y - ((await nav.boundingBox())!.y + (await nav.boundingBox())!.height))).toBeGreaterThanOrEqual(0);
    await page.waitForTimeout(1000);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(nav.getByRole('button').last()).toHaveAttribute('aria-current', 'true');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(nav.locator('[aria-current]')).toHaveCount(0);
  }
  await expect(watcher.getByRole('navigation', { name: 'Parts of this page' }).getByRole('button').first()).toHaveText('Who was who', { timeout: 10_000 });
  for (const page of [host, player, watcher]) await page.context().close();
});

test('the controls of a day stay in one row on every phone', async ({ browser, request }) => {
  const { as, seats, playToDay, openHost } = await table(request, names);
  await playToDay(['werewolf', 'villager', 'villager', 'seer', 'villager', 'villager']);
  for (const width of [320, 360, 390, 430]) {
    const host = await openHost(browser, { ...phone, viewport: { width, height: 760 }, reducedMotion: 'reduce' });
    for (const language of ['EN', 'ไทย']) {
      await host.getByRole('button', { name: language, exact: true }).click();
      const buttons = host.locator('.day-controls .btn');
      await expect(buttons).toHaveCount(4);
      await expect(buttons.last()).toHaveText(language === 'EN' ? 'End day' : 'จบกลางวัน');
      const row = await host.locator('.day-controls').evaluate((controls) => {
        const inside = controls.getBoundingClientRect();
        const boxes = [...controls.querySelectorAll('.btn')].map((button) => ({ box: button.getBoundingClientRect(), cut: button.scrollWidth > button.clientWidth + 1 }));
        return { rows: new Set(boxes.map(({ box }) => Math.round(box.top))).size, out: boxes.some(({ box }) => box.right > inside.right + 1), cut: boxes.some(({ cut }) => cut) };
      });
      expect(row, `${language} at ${width}`).toEqual({ rows: 1, out: false, cut: false });
    }
    await host.context().close();
  }
  // With a nomination open it asks first, in the same place.
  await as(1, 'nomination.make', { nomineeId: seats[0]!.playerId });
  // Without the motion the panel arrives with, or the button is measured on its way.
  const host = await openHost(browser, { ...phone, reducedMotion: 'reduce' });
  const end = host.locator('.day-end');
  const before = (await end.boundingBox())!;
  await end.click();
  await expect(end).toHaveText('Confirm?');
  await expect(host.getByText('A nomination is open. Ending the day closes it.')).toBeVisible();
  expect(Math.abs((await end.boundingBox())!.y - before.y)).toBeLessThan(2);
  await end.click();
  await expect(host.getByRole('heading', { name: 'Night 2' })).toBeVisible({ timeout: 10_000 });
  await host.context().close();
});

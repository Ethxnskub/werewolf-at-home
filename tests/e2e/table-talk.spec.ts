import { expect, test, type Page } from '@playwright/test';
import { phone, table } from './table';

const names = ['Ada', 'Ben', 'Cora', 'Dex', 'ลาเต้กับบราวนี่ของแท้', 'Fay'];

test('everyone talks in the lobby, and not during the game', async ({ browser, request }) => {
  const { moderate, openHost, openSeat } = await table(request, names);
  const host = await openHost(browser);
  const ada = await openSeat(browser, 0);
  await ada.getByPlaceholder('Message everyone').fill('Is everyone here?');
  await ada.getByRole('button', { name: 'Send' }).click();
  await expect(ada.getByPlaceholder('Message everyone')).toHaveValue('');
  await expect(host.getByText('Is everyone here?')).toBeVisible();
  await host.getByPlaceholder('Message everyone').fill('Starting now');
  await host.keyboard.press('Enter');
  const answer = ada.locator('.chat-message', { hasText: 'Starting now' });
  await expect(answer).toContainText('Moderator');

  await moderate('game.start', { roleCounts: { werewolf: 1, villager: 5 } });
  await expect(ada.getByText('Starting now')).toHaveCount(0);
  await ada.context().close();
  await host.context().close();
});

test('someone who lost their seat taps their name to ask for it back', async ({ browser, request }) => {
  const { code, as, playToDay, openHost } = await table(request, names);
  await playToDay(['werewolf', 'villager', 'villager', 'villager', 'villager', 'villager']);
  for (const seat of [0, 1, 2, 3, 5]) await as(seat, 'client.sync');
  const host = await openHost(browser);
  const context = await browser.newContext(phone);
  const back = await context.newPage();
  await back.goto(`/join/${code}`);
  await back.getByRole('button', { name: names[4]! }).click();
  await expect(back.getByRole('textbox', { name: 'Your name' })).toHaveValue(names[4]!);
  await back.getByRole('button', { name: 'Enter the village' }).click();
  await host.getByRole('button', { name: 'Approve' }).click();
  await expect(back.getByText(`${names[4]} · Seat 5`)).toBeVisible();

  // The next time this phone knows the name by itself.
  await back.goto('/');
  await back.evaluate((room) => localStorage.removeItem(`moonlit.player.${room}`), code);
  await back.goto('/join');
  await expect(back.getByRole('group', { name: 'Names you used on this device' }).getByRole('button')).toHaveText([names[4]!]);
  await context.close();
  await host.context().close();
});

test('everyone sees that the Hunter is choosing, and the vote adds up', async ({ browser, request }) => {
  const { seats, as, moderate, playToDay, openHost, openSeat } = await table(request, names);
  await playToDay(['werewolf', 'hunter', 'villager', 'villager', 'villager', 'villager']);
  await as(0, 'nomination.make', { nomineeId: seats[1]!.playerId });
  await as(2, 'nomination.second');
  for (const seat of [0, 1, 2, 3]) await as(seat, 'vote.cast', { choice: 'die' });
  await moderate('vote.resolve');

  const host = await openHost(browser);
  const other = await openSeat(browser, 3);
  await other.getByRole('button', { name: 'Continue' }).click();
  const title = 'The Hunter is choosing whom to shoot';
  for (const page of [host, other]) await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(other.getByText('Ben is the Hunter and may take one player along.')).toBeVisible();
  // Two did not vote, which counts as live.
  await expect(host.locator('.vote-pct')).toHaveText(['33%', '67%']);
  await expect(host.getByRole('button', { name: 'End day' })).toBeDisabled();

  // One tap only aims, for the moderator and for the Hunter.
  await host.getByRole('button', { name: 'Dex', exact: true }).click();
  await expect(host.getByRole('button', { name: 'Shoot Dex?' })).toBeVisible();
  const hunter = await openSeat(browser, 1);
  await hunter.getByRole('button', { name: 'Continue' }).click();
  await expect(hunter.getByRole('heading', { name: 'Your last shot' })).toBeVisible();
  const cora = hunter.getByRole('button', { name: 'Cora' });
  await cora.click();
  await expect(cora).toContainText('Tap again to shoot');
  await expect(host.getByRole('heading', { name: title })).toBeVisible();
  await cora.click();
  for (const page of [host, other]) await expect(page.getByRole('heading', { name: title })).toHaveCount(0);
  await hunter.context().close();
  await other.context().close();
  await host.context().close();
});

test('players see which roles are in the game before their own card', async ({ browser, request }) => {
  const { moderate, as, openSeat } = await table(request, names);
  const player = await openSeat(browser, 2);
  await expect(player.getByRole('heading', { name: 'Lobby', exact: true })).toBeVisible();
  await moderate('game.start', { roleCounts: { werewolf: 2, seer: 1, villager: 3 } });

  const dialog = player.getByRole('dialog', { name: 'Roles in this game' });
  await expect(dialog.locator('.role-lineup-card')).toHaveText(['×2Werewolf', '×1Seer', '×3Villager']);
  const card = player.getByRole('button', { name: 'Tap to reveal your role' });
  await expect(card).toHaveCount(0);
  await dialog.getByRole('button', { name: 'See my role card' }).click();
  await expect(card).toBeFocused();
  await card.click();
  await player.getByRole('button', { name: 'Hide and close' }).click();

  // Whoever has seen their card gets straight to it from then on.
  await player.reload();
  await expect(card).toBeVisible();
  await player.context().close();

  // When the night has already begun there is no time for the list.
  const late = await openSeat(browser, 4);
  await expect(late.getByRole('dialog', { name: 'Roles in this game' })).toBeVisible();
  for (const seat of [0, 1, 3, 5]) await as(seat, 'player.ready');
  await moderate('game.beginNight');
  await expect(late.getByRole('button', { name: 'Tap to reveal your role' })).toBeVisible();
  await late.context().close();
});

test('a player changes their name in the lobby', async ({ browser, request }) => {
  const { as, openHost, openSeat } = await table(request, names);
  await as(0, 'chat.send', { channel: 'all', text: 'Who am I?' });
  const host = await openHost(browser);
  const ada = await openSeat(browser, 0);
  const pen = ada.getByRole('button', { name: 'Change your name' });
  const rename = async (name: string) => {
    await ada.getByRole('textbox', { name: 'Your name' }).fill(name);
    await ada.getByRole('button', { name: 'Save' }).click();
  };
  await pen.click();
  await rename('BEN ');
  await expect(ada.getByRole('alert')).toHaveText('Someone here already has that name.');
  await rename('Ada the Great');
  await expect(ada.getByRole('heading', { name: "You're in, Ada the Great" })).toBeVisible();
  await expect(ada.getByRole('dialog')).toHaveCount(0);
  await expect(host.locator('.nw-roster-name').first()).toHaveText('Ada the Great');
  await expect(host.locator('.chat-message', { hasText: 'Who am I?' })).toContainText('Ada the Great');
  await ada.context().close();
  await host.context().close();
});

test('the pack talks behind the same button as everyone, in red', async ({ browser, request }) => {
  const { as, seats, moderate, playToDay, openHost, openSeat } = await table(request, [...names, 'Gus']);
  await playToDay(['werewolf', 'werewolf', 'villager', 'villager', 'villager', 'villager', 'villager']);
  await as(1, 'chat.send', { channel: 'wolves', text: 'Seat 3 is the seer' });
  const [host, wolf, villager] = [await openHost(browser), await openSeat(browser, 0), await openSeat(browser, 2)];
  const button = (page: Page) => page.getByRole('button', { name: /^Chat/ });
  const sheet = (page: Page) => page.getByRole('dialog', { name: 'Chat' });
  for (const page of [wolf, villager]) await button(page).click();
  await expect(sheet(wolf)).toContainText('Seat 3 is the seer');
  await expect(sheet(villager)).not.toContainText('Seat 3 is the seer');
  await expect(sheet(villager).getByRole('radio')).toHaveCount(0);

  // What a wolf writes stays in the pack unless they choose otherwise.
  await sheet(wolf).getByPlaceholder('Message the pack').fill('Tonight, then');
  await wolf.keyboard.press('Enter');
  await expect(sheet(wolf).locator('.chat-message[data-mine]')).toHaveAttribute('data-channel', 'wolves');
  await expect(sheet(wolf)).toHaveClass(/tone-wolves/);
  await sheet(wolf).getByRole('radio', { name: 'Everyone' }).click();
  await expect(sheet(wolf)).not.toHaveClass(/tone-wolves/);
  await sheet(wolf).getByPlaceholder('Message everyone').fill('I trust Cora');
  await wolf.keyboard.press('Enter');
  await expect(sheet(villager)).toContainText('I trust Cora');
  await expect(sheet(villager)).not.toContainText('Tonight, then');
  await expect(host.locator('.chat-box')).toContainText('Tonight, then');

  // At night the village only reads, and the pack is back to itself.
  await sheet(villager).getByRole('button', { name: 'Close' }).click();
  await moderate('day.end');
  await expect(sheet(wolf).getByPlaceholder('Message the pack')).toBeVisible({ timeout: 8000 });
  await host.getByPlaceholder('Message everyone').fill('Close your eyes');
  await host.keyboard.press('Enter');
  await button(villager).click();
  await expect(sheet(villager)).toContainText('The village writes by day.');
  await expect(sheet(villager)).toContainText('Close your eyes');
  // A count on the button would tell who gets messages at night.
  await sheet(villager).getByRole('button', { name: 'Close' }).click();
  await sheet(wolf).getByRole('button', { name: 'Close' }).click();
  await as(1, 'chat.send', { channel: 'wolves', text: 'Psst' });
  await wolf.waitForTimeout(2500);
  for (const page of [wolf, villager]) await expect(button(page)).toHaveText('Chat');
  for (const page of [wolf, villager]) await button(page).click();
  await expect(sheet(wolf)).toContainText('Psst');
  await expect(sheet(villager)).not.toContainText('Psst');

  // Once out, they see everything.
  await moderate('moderator.override', { action: 'kill', playerId: seats[2]!.playerId });
  await expect(sheet(villager)).toContainText('Tonight, then');
  await expect(sheet(villager)).toHaveClass(/tone-dead/);
  await expect(sheet(villager).getByPlaceholder('Message the dead')).toBeVisible();
  for (const page of [host, wolf, villager]) await page.context().close();
});

test('whoever nominated waits ten seconds before the next time', async ({ browser, request }) => {
  const { as, seats, playToDay, openSeat } = await table(request, names);
  await playToDay(['werewolf', 'villager', 'villager', 'villager', 'villager', 'villager']);
  await as(1, 'nomination.make', { nomineeId: seats[2]!.playerId });
  await as(3, 'nomination.second');
  for (const seat of [0, 1, 2, 3, 4, 5]) await as(seat, 'vote.cast', { choice: 'live' });
  const [nominator, other] = [await openSeat(browser, 1), await openSeat(browser, 4)];
  const wait = nominator.getByRole('button', { name: /You can nominate again in \d+ s/ });
  await expect(wait).toBeDisabled();
  await other.getByRole('radio', { name: /Dex/ }).or(other.getByRole('button', { name: /Dex/ })).first().click();
  await expect(other.getByRole('button', { name: 'Nominate Dex' })).toBeEnabled();
  await expect(nominator.getByRole('button', { name: 'Pick a player to nominate' })).toBeVisible({ timeout: 13_000 });
  for (const page of [nominator, other]) await page.context().close();
});

test('the end of a game tells every screen who had which role', async ({ browser, request }) => {
  const { as, seats, moderate, playToDay, openHost, openSeat } = await table(request, names);
  await playToDay(['werewolf', 'tanner', 'villager', 'seer', 'villager', 'villager']);
  const [host, seer] = [await openHost(browser), await openSeat(browser, 3)];
  await moderate('moderator.override', { action: 'kill', playerId: seats[3]!.playerId });
  // The vote that ends the game is announced first, and the cards wait for that.
  await as(0, 'nomination.make', { nomineeId: seats[1]!.playerId });
  await as(2, 'nomination.second');
  for (const seat of [0, 2, 4, 5, 1]) await as(seat, 'vote.cast', { choice: seat === 1 ? 'live' : 'die' });
  for (const page of [host, seer]) {
    const reveal = page.getByRole('region', { name: 'Who was who' });
    await expect(reveal.getByRole('listitem')).toHaveCount(names.length, { timeout: 10_000 });
    await expect(reveal.getByRole('listitem').first()).toContainText('Tanner');
    await expect(reveal.getByRole('listitem').filter({ hasText: 'Dex' })).toContainText('Seer');
    await expect(reveal.getByRole('listitem').filter({ hasText: names[0]! })).toContainText('Werewolf');
  }
  await expect(seer.getByRole('region', { name: 'Who was who' }).getByRole('listitem').filter({ hasText: 'Dex' })).toContainText('You · Out');
  for (const page of [host, seer]) await page.context().close();
});

test('the story tells a finished game one night and one day at a time', async ({ browser, request }) => {
  const { as, seats, playToDay, openHost, openSeat } = await table(request, names);
  await playToDay(['werewolf', 'villager', 'villager', 'seer', 'villager', 'villager']);
  await as(1, 'nomination.make', { nomineeId: seats[0]!.playerId });
  await as(2, 'nomination.second');
  for (const seat of [0, 1, 2, 3, 4, 5]) await as(seat, 'vote.cast', { choice: seat === 0 ? 'live' : 'die' });
  const [host, player] = [await openHost(browser), await openSeat(browser, 3)];
  for (const page of [host, player]) {
    const story = page.getByRole('region', { name: 'Story of the game' });
    await expect(story.getByRole('group', { name: 'Night 1' })).toContainText('Nobody died that night', { timeout: 10_000 });
    await expect(story.getByRole('button', { name: 'Back' })).toBeDisabled();
  }
  const reveal = player.getByRole('dialog').getByRole('button', { name: 'Continue' });
  if (await reveal.count()) await reveal.click();
  const story = player.getByRole('region', { name: 'Story of the game' });
  await story.getByRole('button', { name: 'Day 1' }).last().click();
  const day = story.getByRole('group', { name: 'Day 1' });
  await expect(day).toContainText(`The village votes on ${names[0]}`);
  await expect(day).toContainText('voted out');
  await expect(day).toContainText('The village wins');
  await story.getByRole('button', { name: 'From the start' }).click();
  await expect(story.getByRole('group', { name: 'Night 1' })).toBeVisible();
  for (const page of [host, player]) await page.context().close();
});

test('the pack sees whom each of them wants, and agrees with one tap', async ({ browser, request }) => {
  const { moderate, playToDay, openHost, openSeat } = await table(request, [...names, 'Gus']);
  await playToDay(['werewolf', 'werewolf', 'villager', 'villager', 'villager', 'villager', 'villager']);
  await moderate('day.end');
  const [host, wolf, other] = [await openHost(browser), await openSeat(browser, 0), await openSeat(browser, 1)];
  const council = (page: Page) => page.getByRole('region', { name: 'The pack' });
  await expect(council(wolf)).toContainText('Nobody has chosen yet', { timeout: 10_000 });
  await other.getByRole('radio', { name: 'Cora' }).click();
  await other.getByRole('button', { name: 'Confirm Cora' }).click();
  await expect(council(other)).toContainText(`Waiting for ${names[0]}.`);

  // The first wolf sees it, wants someone else, and the pack is torn.
  await expect(council(wolf)).toContainText('Ben chose Cora. Do you agree?');
  await expect(wolf.getByRole('radio', { name: /Cora.*Ben chose/ })).toBeVisible();
  await wolf.getByRole('radio', { name: 'Dex' }).click();
  await wolf.getByRole('button', { name: 'Confirm Dex' }).click();
  for (const page of [wolf, other]) await expect(council(page)).toContainText('You do not agree yet');
  await expect(host.getByText('The pack does not agree yet.')).toBeVisible();

  // One tap settles it, and even then there is a way to think again.
  await council(wolf).getByRole('button', { name: 'Agree on Cora' }).click();
  for (const page of [wolf, other]) await expect(council(page)).toContainText('The pack agrees: Cora.');
  await expect(host.getByText('Everyone has chosen on their phone.')).toBeVisible();
  await wolf.getByRole('button', { name: 'Change my choice' }).click();
  await expect(wolf.getByRole('radio', { name: /Cora/ })).toBeChecked();
  for (const page of [host, wolf, other]) await page.context().close();
});

test('the moderator goes back to the lobby, which ends the game for everyone', async ({ browser, request }) => {
  const { moderate, playToDay, openHost, openSeat, openWatcher } = await table(request, names);
  const roles = ['werewolf', 'villager', 'villager', 'seer', 'villager', 'villager'];
  const roleCounts = { werewolf: 1, villager: 4, seer: 1 };
  await playToDay(roles);
  const [host, player, away, watcher] = [await openHost(browser, phone), await openSeat(browser, 2), await openSeat(browser, 3), await openWatcher(browser, 'Gus')];
  for (const page of [away, watcher]) await expect(page.getByText('Day 1')).toBeVisible();
  // A phone without a connection, and one with a window open, come along as well.
  await away.context().setOffline(true);
  await player.getByRole('button', { name: 'How to play' }).click();
  await expect(player.getByRole('dialog')).toBeVisible();

  await host.getByRole('button', { name: 'Lobby' }).click();
  const ways = host.getByRole('dialog', { name: 'Go back to' });
  await expect(ways).toContainText('This ends the game now. All players come back with you');
  // A tap is not enough to end a game, and letting go early does nothing.
  const end = ways.getByRole('button', { name: 'Hold to end the game' });
  await end.click({ delay: 250 });
  await expect(ways.getByText('Keep holding…')).toBeVisible();
  await expect(player.getByRole('dialog')).toBeVisible();
  await expect(end).toBeVisible();
  await end.click({ delay: 1200 });
  await expect(host.getByRole('button', { name: 'Show invite' })).toBeVisible();
  await expect(host.getByText('6 players', { exact: true })).toBeVisible();
  const ended = 'The moderator ended the game';
  await expect(player.getByText(ended)).toBeVisible({ timeout: 10_000 });
  await expect(player.getByRole('dialog')).toHaveCount(0);
  await player.getByRole('button', { name: 'Change your name' }).click({ trial: true });
  await expect(watcher.getByText(ended)).toBeVisible({ timeout: 10_000 });
  await expect(away.getByText(ended)).toHaveCount(0);
  await away.context().setOffline(false);
  await expect(away.getByText(ended)).toBeVisible({ timeout: 15_000 });

  // The next game starts from there, and one that was played to its end was not cut short.
  await moderate('game.start', { roleCounts });
  await expect(player.getByText(ended)).toHaveCount(0, { timeout: 10_000 });
  await moderate('game.beginNight');
  await moderate('moderator.override', { action: 'endGame', winner: 'village' });
  await expect(player.getByRole('heading', { name: 'Who was who' })).toBeVisible({ timeout: 10_000 });
  await host.getByRole('button', { name: 'Back to the lobby' }).click();
  await expect(player.getByRole('button', { name: 'Change your name' })).toBeVisible({ timeout: 10_000 });
  await expect(player.getByText(ended)).toHaveCount(0);
  // From the lobby the same button leads to the dashboard, as before.
  await host.getByRole('button', { name: 'Dashboard' }).click();
  await expect(host).toHaveURL(/\/host$/);
  for (const page of [host, player, away, watcher]) await page.context().close();
});

test('someone who came back under a new name gets their seat back, and no role is added', async ({ browser, request }) => {
  const { code, moderate, playToDay, openHost, openSeat } = await table(request, names);
  await playToDay(['werewolf', 'villager', 'villager', 'seer', 'villager', 'villager']);
  const here = await openSeat(browser, 0);
  await expect(here.getByText('Day 1')).toBeVisible();
  await request.post(`/api/rooms/${code}/spectate`, { data: { name: 'New Cora' } });
  const host = await openHost(browser, phone);
  await moderate('moderator.override', { action: 'endGame', winner: 'village' });
  const next = host.getByRole('region', { name: 'Next game' });
  await expect(next.getByText('7 players')).toBeVisible({ timeout: 10_000 });
  await expect(next.getByText('Which role should be added?')).toBeVisible();

  const who = next.getByLabel('Who is New Cora?');
  await expect(who.locator('option', { hasText: 'Was Ada' })).toHaveCount(0);
  await who.selectOption({ label: 'Was Cora · no new role' });
  await expect(next.getByText('6 players')).toBeVisible();
  await expect(next.getByText('Which role should be added?')).toHaveCount(0);
  await next.getByRole('button', { name: 'Start the next game' }).click();
  await host.getByRole('button', { name: 'Players', exact: true }).click();
  await expect(host.getByTitle('New Cora', { exact: true })).toBeVisible();
  for (const page of [host, here]) await page.context().close();
});

test('whoever is silenced cannot nominate, but can second and vote', async ({ browser, request }) => {
  const { as, seats, moderate, playToDay, openSeat } = await table(request, names);
  await playToDay(['werewolf', 'spellcaster', 'villager', 'villager', 'villager', 'villager']);
  // The Spellcaster wakes from the second night on.
  await moderate('day.end');
  await moderate('night.next');
  await as(1, 'night.action', { targetId: seats[2]!.playerId });
  let { phase } = await moderate('night.next');
  while (phase === 'NIGHT') ({ phase } = await moderate('night.next'));
  await moderate('night.confirm');

  const cora = await openSeat(browser, 2);
  await expect(cora.getByText('You are silenced today. You can still second a nomination and vote.')).toBeVisible();
  await expect(cora.getByRole('radiogroup', { name: 'Nominate someone' })).toHaveCount(0);
  await as(3, 'nomination.make', { nomineeId: seats[0]!.playerId });
  await cora.getByRole('button', { name: 'Second the nomination' }).click();
  await cora.getByRole('button', { name: /Vote die/ }).click();
  await expect(cora.getByText('You voted die')).toBeVisible();
  await cora.context().close();
});

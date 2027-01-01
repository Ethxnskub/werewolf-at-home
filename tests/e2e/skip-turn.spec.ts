import { expect, test } from '@playwright/test';
import { MODERATOR_PASSWORD } from '../moderatorPassword';

interface Joined {
  playerId: string;
  token: string;
}

test('skipping a night turn keeps the Amulet and saves the Troublemaker’s power', async ({ request, browser }) => {
  const auth = await request.post('/api/moderator/auth', { data: { password: MODERATOR_PASSWORD } });
  const moderator = { 'x-moderator-session': ((await auth.json()) as { token: string }).token };
  const created = await request.post('/api/rooms', { headers: moderator, data: { revealOnDeath: false, amuletOn: true } });
  const { code } = (await created.json()) as { code: string };
  const players: Joined[] = [];
  for (const name of ['Ada', 'Bram', 'Cleo', 'Dax', 'Elin']) {
    players.push((await (await request.post(`/api/rooms/${code}/join`, { data: { name, language: 'en' } })).json()) as Joined);
  }
  const act = (event: string, payload: object = {}, headers: Record<string, string> = moderator) =>
    request.post(`/api/rooms/${code}/action`, { headers, data: { event, payload } });
  const night = async () => (await (await request.get(`/api/rooms/${code}/state`, { headers: moderator })).json()).view;

  await act('game.start', {
    roleCounts: { werewolf: 1, troublemaker: 1, villager: 3 },
    settings: { revealOnDeath: false, amuletOn: true },
  });
  for (const { token } of players) await act('player.ready', {}, { 'x-player-token': token });

  const skipOnPhone = async (kind: string) => {
    const view = await night();
    const step = view.night.steps.find((entry: { kind: string }) => entry.kind === kind);
    const { playerId, token } = players.find((player) => player.playerId === step.actorIds[0])!;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(
      ([key, seat]) => localStorage.setItem(key!, seat!),
      [`moonlit.player.${code}`, JSON.stringify({ playerId, token })],
    );
    const phone = await context.newPage();
    await phone.goto(`/join/${code}`);
    await phone.getByRole('button', { name: 'Skip' }).click();
    await expect(phone.getByText('Choice sent')).toBeVisible();
    await context.close();
    const after = (await night()).night.steps.find((entry: { kind: string }) => entry.kind === kind);
    expect(after.actions).toMatchObject([{ actorId: playerId, choice: 'skip' }]);
  };

  const holderId = (await night()).amulet.holderId;
  await skipOnPhone('amulet');
  expect((await night()).amulet.holderId).toBe(holderId);

  for (let view = await night(); view.night.steps[view.night.currentIndex].kind !== 'troublemaker'; view = await night()) {
    await act('night.next', { stepId: view.night.currentStepId });
  }
  await skipOnPhone('troublemaker');
});

import { expect, type Locator, test } from '@playwright/test';
import { io as connectClient, type Socket } from 'socket.io-client';
import { MODERATOR_PASSWORD } from '../moderatorPassword';

interface JoinedPlayer {
  id: string;
  name: string;
  token: string;
}

const baseUrl = 'http://127.0.0.1:3100';

function emitAck<T = { ok: boolean; error?: string }>(socket: Socket, event: string, payload: unknown = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No ack for ${event}`)), 5000);
    socket.emit(event, payload, (response: T) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

function openPlayerSocket(code: string, token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connectClient(baseUrl, {
      auth: { code, playerToken: token },
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    const timer = setTimeout(() => reject(new Error('Player socket did not connect')), 5000);
    socket.on('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.on('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

test('moderator kicks a player, runs a night and a day vote in the browser', async ({ request, browser }) => {
  const auth = await request.post('/api/moderator/auth', { data: { password: MODERATOR_PASSWORD } });
  expect(auth.ok()).toBeTruthy();
  const { token } = (await auth.json()) as { token: string };
  const created = await request.post('/api/rooms', {
    headers: { 'x-moderator-session': token },
    data: { revealOnDeath: true, amuletOn: false },
  });
  expect(created.ok()).toBeTruthy();
  const room = (await created.json()) as { code: string };

  const names = ['Ada', 'Ben', 'Cora', 'Dex', 'Eli'];
  const players: JoinedPlayer[] = [];
  for (const name of names) {
    const joined = await request.post(`/api/rooms/${room.code}/join`, { data: { name } });
    expect(joined.status()).toBe(201);
    const body = (await joined.json()) as { playerId: string; token: string };
    players.push({ id: body.playerId, name, token: body.token });
  }

  const hostContext = await browser.newContext();
  const host = await hostContext.newPage();
  await host.goto(`/host/${room.code}`);
  await host.fill('#moderator-password-host', MODERATOR_PASSWORD);
  await host.getByRole('button', { name: 'Unlock console' }).click();
  await expect(host.getByText(room.code).first()).toBeVisible();

  await host.getByRole('button', { name: 'Kick Eli' }).click();
  await host.getByRole('button', { name: 'Confirm kick Eli' }).click();
  await expect(host.getByRole('button', { name: 'Kick Eli' })).toHaveCount(0);

  const rejoined = await request.post(`/api/rooms/${room.code}/join`, { data: { name: 'Eli' } });
  expect(rejoined.status()).toBe(201);
  const eli = (await rejoined.json()) as { playerId: string; token: string };
  players[4] = { id: eli.playerId, name: 'Eli', token: eli.token };
  await host.reload();
  await expect(host.getByText('5 players', { exact: true })).toBeVisible({ timeout: 15_000 });

  await host.getByRole('button', { name: 'Add Werewolf' }).first().click();
  await host.getByRole('button', { name: 'Fill remaining with Villagers' }).click();
  await host.getByRole('button', { name: /Deal roles and start/ }).click();

  const sockets: Socket[] = [];
  for (const player of players) {
    const socket = await openPlayerSocket(room.code, player.token);
    sockets.push(socket);
    expect((await emitAck(socket, 'player.ready')).ok).toBe(true);
  }
  await expect(host.getByText(/Night 1/).first()).toBeVisible({ timeout: 15_000 });

  // A new scene opens on every screen at once, and until then the buttons of the last one are off.
  const tap = async (button: Locator) => {
    await button.click();
    // Some buttons only ask whether you are sure, so there is not always an answer to wait for.
    await host.waitForTimeout(250);
    await expect(host.locator('[data-changing]')).toHaveCount(0);
  };
  for (let step = 0; step < 12; step += 1) {
    const confirm = host.getByRole('button', { name: 'Confirm and open day' });
    if (await confirm.isVisible()) {
      await tap(confirm);
      break;
    }
    const next = host.getByRole('button', { name: /^(Next|Finish night and open Dawn)$/ });
    if (await next.isVisible()) {
      await tap(next);
      continue;
    }
    const skip = host.getByRole('button', { name: 'Skip and continue' });
    if (await skip.isVisible()) {
      await tap(skip);
      continue;
    }
    const dawn = host.getByRole('button', { name: 'Open Dawn review' });
    if (await dawn.isVisible()) {
      await tap(dawn);
      continue;
    }
    await host.waitForTimeout(80);
  }
  await expect(host.getByText(/Day 1/).first()).toBeVisible({ timeout: 10_000 });

  expect((await emitAck(sockets[0]!, 'nomination.make', { nomineeId: players[1]!.id })).ok).toBe(true);
  expect((await emitAck(sockets[2]!, 'nomination.second')).ok).toBe(true);
  for (let index = 0; index < sockets.length; index += 1) {
    const vote = await emitAck<{ ok: boolean; resolved?: boolean }>(sockets[index]!, 'vote.cast', { choice: 'live' });
    expect(vote.ok).toBe(true);
    expect(vote.resolved).toBe(index === sockets.length - 1);
  }
  // The page polls, and asks before ending a day it still shows a nomination for.
  await expect(host.getByText('No nomination yet.')).toBeVisible({ timeout: 10_000 });
  await host.getByRole('button', { name: 'End day' }).click();
  await expect(host.getByText(/Night 2/).first()).toBeVisible({ timeout: 10_000 });

  for (const socket of sockets) socket.close();
  await hostContext.close();
});

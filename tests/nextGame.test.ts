import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { ModeratorView, PlayerView, SpectatorView } from '../shared/views';
import { fitLineup, NextGamePanel } from '../src/host/NextGamePanel';
import { MODERATOR_PASSWORD } from './moderatorPassword';

const tempDir = path.join(os.tmpdir(), `moonlit-village-next-${randomUUID()}`);
type Headers = Record<string, string>;
let server: Server;
let baseUrl = '';
let host: Headers = {};

async function call<T>(method: string, url: string, headers: Headers = {}, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as T };
}

beforeAll(async () => {
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.DATA_DIR = tempDir;
  const { createApp } = await import('../server/app.js');
  const { createPollCapture } = await import('../server/httpTransport.js');
  server = createServer(createApp(createPollCapture().io));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const auth = await call<{ token: string }>('POST', '/api/moderator/auth', {}, { password: MODERATOR_PASSWORD });
  host = { 'x-moderator-session': auth.body.token };
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await (await import('../server/db.js')).db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function startedRoom() {
  const { code } = (await call<{ code: string }>('POST', '/api/rooms', host, {})).body;
  const join = (name: string) =>
    call<{ playerId?: string; token?: string; error?: string }>('POST', `/api/rooms/${code}/join`, {}, { name });
  for (const name of ['Ada', 'Ben', 'Cora', 'Dex', 'Eli']) await join(name);
  const act = (event: string, payload: unknown = {}) =>
    call<{ ack: { ok: boolean; error?: string }; view: ModeratorView }>('POST', `/api/rooms/${code}/action`, host, { event, payload });
  expect((await act('game.start', { roleCounts: { werewolf: 1, villager: 4 } })).body.ack.ok).toBe(true);
  const watch = async (name: string) =>
    (await call<{ spectatorId: string; token: string }>('POST', `/api/rooms/${code}/spectate`, {}, { name })).body;
  return { code, join, act, watch };
}

describe('joining a room with a game in progress', () => {
  it('sends newcomers to watch, and players who lost their session to the moderator', async () => {
    const { join } = await startedRoom();
    expect(await join('Newcomer')).toMatchObject({ status: 409, body: { error: 'already_started' } });
    expect(await join('ada')).toMatchObject({ status: 409, body: { error: 'name_taken' } });
  });

  it('seats chosen watchers in the next game with the roles the moderator added', async () => {
    const { code, act, watch } = await startedRoom();
    const mind = await watch('Mind');
    const twin = await watch('Ada');
    const stays = await watch('Stays');
    await act('moderator.override', { action: 'endGame', winner: 'village' });

    const spectatorIds = [mind.spectatorId, twin.spectatorId];
    const wrong = await act('game.playAgain', { spectatorIds });
    expect(wrong.body.ack.ok).toBe(false);
    expect(wrong.body.view.spectators).toHaveLength(3);

    const roleCounts = { werewolf: 1, villager: 4, seer: 1, bodyguard: 1 };
    const next = (await act('game.playAgain', { spectatorIds, roleCounts })).body;
    expect(next.ack.ok).toBe(true);
    expect(next.view.phase).toBe('DEALING');
    expect(next.view.players.map((player) => player.name)).toEqual(['Ada', 'Ben', 'Cora', 'Dex', 'Eli', 'Mind', 'Ada 2']);
    expect(next.view.players.map((player) => player.seatNo)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(next.view.spectators.map((entry) => entry.name)).toEqual(['Stays']);

    const state = `/api/rooms/${code}/state`;
    const told = await call('GET', state, { 'x-spectator-token': mind.token });
    expect(told).toMatchObject({ status: 403, body: { error: 'spectator_promoted', playerId: mind.spectatorId } });
    const phone = await call<{ view: PlayerView }>('GET', state, { 'x-player-token': mind.token });
    expect(phone.body.view.you).toMatchObject({ name: 'Mind', seatNo: 6 });
    expect(phone.body.view.you.roleKey).toBeTruthy();
    expect((await call('GET', state, { 'x-spectator-token': stays.token })).status).toBe(200);
  });

  it('gives someone who came back under a new name their own seat, without another role', async () => {
    const { code, act, watch, join } = await startedRoom();
    const before = (await act('client.sync')).body.view.players;
    const [ada, , cora] = before;
    const [ten, mind] = [await watch('Ten'), await watch('Mind')];
    await act('moderator.override', { action: 'endGame', winner: 'village' });
    const again = (replacing: Record<string, string>, spectatorIds = [ten.spectatorId], roleCounts?: Record<string, number>) =>
      act('game.playAgain', { spectatorIds, replacing, ...(roleCounts && { roleCounts }) });

    // Nobody takes the seat of someone who is there, of nobody, or a seat that is taken already.
    const { setPlayerConnected } = await import('../server/store.js');
    await setPlayerConnected(cora!.id, true);
    expect((await again({ [ten.spectatorId]: cora!.id })).body.ack.error).toBe('That player is here again.');
    await setPlayerConnected(cora!.id, false);
    expect((await again({ [ten.spectatorId]: 'nobody' })).body.ack.error).toBe('Player not found.');
    const both = [ten.spectatorId, mind.spectatorId];
    expect((await again({ [ten.spectatorId]: cora!.id, [mind.spectatorId]: cora!.id }, both)).body.ack.error).toBe('Player not found.');

    // The same five roles fit, with one newcomer in an old seat.
    const next = (await again({ [ten.spectatorId]: cora!.id })).body;
    expect(next.ack.ok).toBe(true);
    expect(next.view.players.map(({ name, seatNo }) => `${seatNo} ${name}`)).toEqual(['1 Ada', '2 Ben', '3 Ten', '4 Dex', '5 Eli']);
    expect(next.view.roleCounts).toEqual({ werewolf: 1, villager: 4 });
    const state = `/api/rooms/${code}/state`;
    const phone = await call<{ view: PlayerView }>('GET', state, { 'x-player-token': ten.token });
    expect(phone.body.view.you).toMatchObject({ name: 'Ten', seatNo: 3 });
    // The old name is free, and nobody has to approve anything for a seat that is gone.
    expect(await join('Cora')).toMatchObject({ status: 409, body: { error: 'already_started' } });
    expect(ada!.name).toBe('Ada');

    // An old seat and a new one in the same round.
    await act('moderator.override', { action: 'endGame', winner: 'wolf' });
    const last = (await again({ [mind.spectatorId]: ada!.id }, [mind.spectatorId, (await watch('Ada')).spectatorId], { werewolf: 2, villager: 4 })).body;
    expect(last.ack.ok).toBe(true);
    expect(last.view.players.map(({ name, seatNo }) => `${seatNo} ${name}`)).toEqual(['1 Mind', '2 Ben', '3 Ten', '4 Dex', '5 Eli', '6 Ada']);
  });

  it('hides roles from spectators until the moderator approves them, game by game', async () => {
    const { code, act, watch } = await startedRoom();
    const [friend, sneaky] = [await watch('Friend'), await watch('Sneaky')];
    const rolesSeen = async (token: string) => {
      const res = await call<{ view: SpectatorView }>('GET', `/api/rooms/${code}/state`, { 'x-spectator-token': token });
      return res.body.view.players.filter((player) => player.roleKey).length;
    };
    const decide = (spectatorId: string, approve: boolean) => act('spectator.decide', { spectatorId, approve });
    expect(await rolesSeen(friend.token)).toBe(0);

    const approved = (await decide(friend.spectatorId, true)).body;
    expect(approved.view.spectators.map((entry) => entry.access)).toEqual(['approved', 'pending']);
    expect(await rolesSeen(friend.token)).toBe(5);
    expect(await rolesSeen(sneaky.token)).toBe(0);
    await decide(friend.spectatorId, false);
    expect(await rolesSeen(friend.token)).toBe(0);

    const self = await call<{ ack: { ok: boolean } }>(
      'POST',
      `/api/rooms/${code}/action`,
      { 'x-spectator-token': sneaky.token },
      { event: 'spectator.decide', payload: { spectatorId: sneaky.spectatorId, approve: true } },
    );
    expect(self.body.ack.ok).toBe(false);
    expect((await decide('nobody', true)).body.ack.ok).toBe(false);

    await decide(friend.spectatorId, true);
    await act('moderator.override', { action: 'endGame', winner: 'village' });
    expect((await act('game.playAgain')).body.ack.ok).toBe(true);
    expect(await rolesSeen(friend.token)).toBe(0);
  });

  it('lets a watcher take the seat of a kicked player', async () => {
    const { act, watch } = await startedRoom();
    const players = (await act('client.sync')).body.view.players;
    await act('player.kick', { playerId: players.find((player) => player.role === 'villager')!.id });
    const sub = await watch('Sub');
    await act('moderator.override', { action: 'endGame', winner: 'village' });
    expect((await act('game.playAgain')).body.ack.error).toBe('A game needs between 5 and 20 players.');
    const next = (await act('game.playAgain', { spectatorIds: [sub.spectatorId] })).body;
    expect(next.ack.ok).toBe(true);
    expect(next.view.players.at(-1)).toMatchObject({ name: 'Sub', seatNo: 5 });
  });
});

describe('NextGamePanel', () => {
  it('fits the last lineup to the new player count', () => {
    const base = { werewolf: 1, seer: 1, villager: 3 };
    expect(fitLineup(base, 5, [])).toEqual({ counts: base, chosen: [], mode: 'add' });
    expect(fitLineup(base, 7, ['witch'])).toMatchObject({ chosen: ['witch', 'villager'], counts: { ...base, witch: 1, villager: 4 } });
    expect(fitLineup(base, 6, ['seer']).chosen).toEqual(['villager']);
    expect(fitLineup(base, 4, ['seer'])).toMatchObject({ mode: 'remove', chosen: ['seer'], counts: { seer: 0, villager: 3 } });
  });

  it('asks for one role per newcomer who is still watching', () => {
    const players = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, seatNo: i + 1, connected: true })) as ModeratorView['players'];
    const spectators = [
      { id: 's1', name: 'Mind', connected: true, access: 'pending' as const },
      { id: 's2', name: 'Gone', connected: false, access: 'pending' as const },
    ];
    const view = { players, spectators, roleCounts: { werewolf: 1, villager: 4 } };
    const html = renderToStaticMarkup(createElement(NextGamePanel, { view, lang: 'en', send: async () => true }));
    expect(html.match(/<select/g)).toHaveLength(1);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toContain('6 players');
  });

  it('asks whether a newcomer is someone who went offline', () => {
    const players = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, seatNo: i + 1, connected: i !== 2 })) as ModeratorView['players'];
    const spectators = [{ id: 's1', name: 'Mind', connected: true, access: 'pending' as const }];
    const view = { players, spectators, roleCounts: { werewolf: 1, villager: 4 } };
    const html = renderToStaticMarkup(createElement(NextGamePanel, { view, lang: 'en', send: async () => true }));
    expect(html).toContain('aria-label="Who is Mind?"');
    expect(html).toContain('New player (+1 role)');
    expect(html).toContain('Was P2 · no new role');
    expect(html).not.toContain('Was P1');
    // Until the moderator says so, they are a new player.
    expect(html).toContain('6 players');
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { ModeratorView, PlayerView, StatsView } from '../shared/views';

const tempDir = path.join(os.tmpdir(), `moonlit-village-stats-${randomUUID()}`);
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
  const auth = await call<{ token: string }>('POST', '/api/moderator/auth', {}, { password: 'ModeratorNut' });
  host = { 'x-moderator-session': auth.body.token };
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await (await import('../server/db.js')).db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

type Action<V> = { ack: { ok: boolean; error?: string; [key: string]: unknown }; view: V };

const NAMES = ['Ada', 'Ben', 'Cora', 'Dex', 'Eli', 'Fay'];

async function room(names = NAMES) {
  const { code } = (await call<{ code: string }>('POST', '/api/rooms', host, {})).body;
  const players: Array<{ id: string; name: string; headers: Headers }> = [];
  for (const name of names) {
    const { body } = await call<{ playerId: string; token: string }>('POST', `/api/rooms/${code}/join`, {}, { name });
    players.push({ id: body.playerId, name, headers: { 'x-player-token': body.token } });
  }
  const act = async (event: string, payload: unknown = {}) =>
    (await call<Action<ModeratorView>>('POST', `/api/rooms/${code}/action`, host, { event, payload })).body;
  const as = async (index: number, event: string, payload: unknown = {}) =>
    (await call<Action<PlayerView>>('POST', `/api/rooms/${code}/action`, players[index]!.headers, { event, payload })).body;
  const see = async (index: number) =>
    (await call<{ view: PlayerView }>('GET', `/api/rooms/${code}/state`, players[index]!.headers)).body.view;
  const start = () => act('game.start', { roleCounts: { werewolf: 1, villager: names.length - 1 } });
  const kill = (index: number) => act('moderator.override', { action: 'kill', playerId: players[index]!.id });
  const setRole = (index: number, roleKey: string) =>
    act('moderator.override', { action: 'setRole', playerId: players[index]!.id, roleKey });
  return { code, players, act, as, see, start, kill, setRole };
}

const stats = async () => (await call<StatsView>('GET', '/api/stats', host)).body;

describe('timers chosen by the moderator', () => {
  it('start at the usual times and drive the day, the nomination and the vote', async () => {
    const { act, as, start, players, setRole } = await room();
    expect((await act('client.sync')).view.settings.timers).toEqual({ day: 600, nomination: 45, vote: 60 });
    await act('settings.update', { timers: { day: 180, vote: 30 } });
    const changed = await act('settings.update', { timers: { nomination: 90, day: 7 } });
    expect(changed.view.settings.timers).toEqual({ day: 180, nomination: 90, vote: 30 });
    expect(changed.view.settings.revealOnDeath).toBe(true);

    await start();
    for (let i = 0; i < players.length; i += 1) await setRole(i, i === 0 ? 'werewolf' : 'villager');
    await act('game.beginNight');
    for (let i = 0; i < 6 && (await act('client.sync')).view.phase === 'NIGHT'; i += 1) await act('night.next');
    const { view } = await act('night.confirm');
    expect(view.phase).toBe('DAY');
    expect(view.day!.timerTotalMs).toBe(180_000);
    expect(Math.round(view.day!.remainingMs / 1000)).toBe(180);
    const nominated = await as(1, 'nomination.make', { nomineeId: players[2]!.id });
    expect(Math.round((nominated.view.day!.nominationDeadline! - Date.now()) / 1000)).toBe(90);
    const seconded = await as(3, 'nomination.second');
    expect(seconded.view.day!.timerTotalMs).toBe(30_000);
    expect((await act('settings.update', { timers: { day: 300 } })).ack.ok).toBe(false);
  });

  it('can change after a game, for the next one', async () => {
    const { act, start } = await room();
    await start();
    await act('moderator.override', { action: 'endGame', winner: 'draw' });
    expect((await act('settings.update', { revealOnDeath: false })).ack.ok).toBe(false);
    const ended = await act('settings.update', { timers: { day: 300 } });
    expect(ended.view).toMatchObject({ phase: 'ENDED', settings: { timers: { day: 300 } } });
    expect((await act('game.playAgain')).view.settings.timers?.day).toBe(300);
  });
});

describe('ghost chat', () => {
  it('is only for eliminated players, and the moderator reads along', async () => {
    const { act, as, see, start, kill, players, code } = await room();
    await start();
    for (let i = 0; i < players.length; i += 1) await act('moderator.override', { action: 'setRole', playerId: players[i]!.id, roleKey: i < 1 ? 'werewolf' : 'villager' });
    expect((await as(1, 'ghost.send', { text: 'hi' })).ack.ok).toBe(false);
    expect((await see(1)).ghostChat).toBeNull();
    await kill(1);
    await kill(2);
    expect((await as(1, 'ghost.send', { text: '  It was Ada!  ' })).ack.ok).toBe(true);
    expect((await see(2)).ghostChat).toMatchObject({ access: 'open', messages: [{ name: 'Ben', text: 'It was Ada!', senderId: players[1]!.id }] });

    const alive = await see(3);
    expect(alive.ghostChat).toBeNull();
    expect(JSON.stringify(alive)).not.toContain('It was Ada!');
    const watcher = (await call<{ token: string }>('POST', `/api/rooms/${code}/spectate`, {}, { name: 'Gus' })).body;
    const watching = await call('GET', `/api/rooms/${code}/state`, { 'x-spectator-token': watcher.token });
    expect(JSON.stringify(watching.body)).not.toContain('It was Ada!');
    expect((await act('client.sync')).view.ghostChat).toMatchObject({ access: 'read', messages: [{ text: 'It was Ada!' }] });
    expect(JSON.stringify((await act('client.sync')).view.log)).not.toContain('It was Ada!');
  });

  it('keeps the Ghost and a Hunter about to shoot out of it', async () => {
    const { as, see, start, kill, setRole, act, players } = await room();
    await start();
    for (const [index, role] of ['werewolf', 'ghost', 'hunter', 'villager', 'villager', 'villager'].entries()) await setRole(index, role);
    await kill(3);
    await as(3, 'ghost.send', { text: 'secret' });
    await kill(1);
    await kill(2);
    expect((await see(1)).ghostChat).toEqual({ access: 'letters', messages: [] });
    expect((await see(2)).ghostChat).toEqual({ access: 'shot', messages: [] });
    expect((await as(1, 'ghost.send', { text: 'x' })).ack.ok).toBe(false);
    await act('hunter.shoot', { hunterId: players[2]!.id, targetId: null });
    await act('moderator.override', { action: 'endGame', winner: 'wolf' });
    expect((await see(1)).ghostChat).toMatchObject({ access: 'open', messages: [{ text: 'secret' }] });
  });

  it('refuses empty, long and hurried messages, and starts clean each game', async () => {
    const { as, see, start, kill, act } = await room();
    await start();
    await kill(1);
    expect((await as(1, 'ghost.send', { text: '   ' })).ack.ok).toBe(false);
    expect((await as(1, 'ghost.send', { text: 'a'.repeat(201) })).ack.ok).toBe(false);
    const sent: boolean[] = [];
    for (let i = 0; i < 6; i += 1) sent.push((await as(1, 'ghost.send', { text: `m${i}` })).ack.ok);
    expect(sent).toEqual([true, true, true, true, true, false]);
    await act('moderator.override', { action: 'endGame', winner: 'draw' });
    await act('game.playAgain');
    await kill(1);
    expect((await see(1)).ghostChat?.messages).toEqual([]);
  });
});

describe('lobby chat', () => {
  it('is for everyone in the room, and closed while a game is played', async () => {
    const { code, players, act, as, see, start, kill } = await room();
    expect((await as(0, 'lobby.send', { text: ' hi all ' })).view.lobbyChat).toMatchObject({
      messages: [{ name: 'Ada', text: 'hi all', senderId: players[0]!.id }],
    });
    expect((await act('lobby.send', { text: 'welcome' })).view.lobbyChat?.messages).toHaveLength(2);
    expect((await see(3)).lobbyChat?.messages.map(({ senderId }) => senderId)).toEqual([players[0]!.id, 'moderator']);
    expect((await as(0, 'lobby.send', { text: ' ' })).ack.ok).toBe(false);

    await start();
    expect((await see(1)).lobbyChat).toBeNull();
    expect((await as(1, 'lobby.send', { text: 'psst' })).ack.ok).toBe(false);
    expect((await act('lobby.send', { text: 'psst' })).ack.ok).toBe(false);
    const watcher = (await call<{ token: string }>('POST', `/api/rooms/${code}/spectate`, {}, { name: 'Gus' })).body;
    const watch = { 'x-spectator-token': watcher.token };
    await kill(1);
    await as(1, 'ghost.send', { text: 'boo' });

    await act('moderator.override', { action: 'endGame', winner: 'draw' });
    const url = `/api/rooms/${code}/action`;
    const sent = await call<Action<PlayerView>>('POST', url, watch, { event: 'lobby.send', payload: { text: 'good game' } });
    expect(sent.body.ack.ok).toBe(true);
    // What was said before the game is still there, and the ghosts keep to their own chat.
    expect((await see(1)).lobbyChat?.messages.map(({ text }) => text)).toEqual(['hi all', 'welcome', 'good game']);
    expect((await see(1)).ghostChat?.messages.map(({ text }) => text)).toEqual(['boo']);
    expect((await see(0)).ghostChat).toBeNull();
  });

  it('ends for someone who was removed', async () => {
    const { act, as, players } = await room();
    await act('player.kick', { playerId: players[2]!.id });
    await as(2, 'lobby.send', { text: 'let me in' });
    expect((await act('client.sync')).view.lobbyChat?.messages).toEqual([]);
  });
});

describe('leaderboard and past games', () => {
  it('outlive the room, survive a kick, and take back an undone ending', async () => {
    const before = await stats();
    const { act, start, players, code, setRole } = await room(['Ivy', 'Jon', 'Kim', 'Lee', 'Max', 'Noa']);
    await start();
    for (let i = 0; i < 6; i += 1) await setRole(i, i === 0 ? 'werewolf' : 'villager');
    await act('moderator.override', { action: 'endGame', winner: 'village' });
    await act('moderator.override', { action: 'undo' });
    expect((await stats()).totalGames).toBe(before.totalGames);
    await act('moderator.override', { action: 'endGame', winner: 'wolf' });
    await act('player.kick', { playerId: players[5]!.id });
    await act('room.leave');
    expect((await call('GET', `/api/rooms/${code}`)).status).toBe(404);

    const after = await stats();
    expect(after.totalGames).toBe(before.totalGames + 1);
    const game = after.games.find((entry) => entry.players.some((player) => player.name === 'Ivy'))!;
    expect(game.winner).toBe('wolf');
    expect(game.players).toHaveLength(6);
    expect(after.leaderboard.find((person) => person.name === 'Ivy')).toMatchObject({ games: 1, wins: 1, topRole: 'werewolf' });
    expect(after.leaderboard.find((person) => person.name === 'Jon')).toMatchObject({ games: 1, wins: 0 });

    expect((await call('DELETE', `/api/stats/games/${game.id}`)).status).toBe(403);
    expect((await call('DELETE', `/api/stats/games/${game.id}`, host)).status).toBe(200);
    expect(JSON.stringify(await stats())).not.toContain('Ivy');
  });

  it('are closed to strangers and open to people in a room', async () => {
    const { code, players } = await room();
    expect((await call('GET', '/api/stats')).status).toBe(403);
    expect((await call('GET', `/api/rooms/${code}/stats`)).status).toBe(401);
    expect((await call('GET', `/api/rooms/${code}/stats`, players[0]!.headers)).status).toBe(200);
    expect((await call('DELETE', '/api/stats/games/x', players[0]!.headers)).status).toBe(403);
  });

  it('join up the same name across nights and rank by wins', async () => {
    const { buildStats } = await import('../server/store/results.js');
    const game = (id: string, endedAt: number, players: Array<[string, boolean, string]>) => ({
      id, endedAt, winner: 'village', rounds: 2, awards: [{ key: 'detective' as const, names: [players[0]![0]] }],
      players: players.map(([name, won, roleKey]) => ({ name, won, roleKey, survived: true })),
    });
    const view = buildStats([
      game('1', 100, [['mind', true, 'seer'], ['Nut', false, 'werewolf']]),
      game('2', 200, [['Mind', true, 'seer'], ['Nut', true, 'villager']]),
    ]);
    expect(view.games.map((entry) => entry.id)).toEqual(['2', '1']);
    expect(view.leaderboard).toEqual([
      { name: 'Mind', games: 2, wins: 2, survived: 2, awards: 2, topRole: 'seer' },
      { name: 'Nut', games: 2, wins: 1, survived: 2, awards: 0, topRole: 'villager' },
    ]);
  });
});

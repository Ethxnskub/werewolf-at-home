import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { ChatView, ModeratorView, PlayerView, SpectatorView, StatsView } from '../shared/views';
import { MODERATOR_PASSWORD } from './moderatorPassword';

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
  const auth = await call<{ token: string }>('POST', '/api/moderator/auth', {}, { password: MODERATOR_PASSWORD });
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
    expect((await act('client.sync')).view.settings.timers).toEqual({ day: 600, nomination: 45, vote: 60, turn: 60, away: 180 });
    await act('settings.update', { timers: { day: 180, vote: 30 } });
    const changed = await act('settings.update', { timers: { nomination: 90, day: 7 } });
    expect(changed.view.settings.timers).toEqual({ day: 180, nomination: 90, vote: 30, turn: 60, away: 180 });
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

describe('the chat', () => {
  const texts = (view: { chat?: ChatView | null }) => view.chat!.messages.map(({ channel, text }) => `${channel}: ${text}`);
  const say = (channel: string, text: string) => ['chat.send', { channel, text }] as const;

  /** Ada and Ben are the pack, and it is the first day. */
  async function atDay() {
    const made = await room([...NAMES, 'Hal', 'Ida', 'Joe']);
    const { act, start, setRole } = made;
    await start();
    const roles = ['werewolf', 'alpha_wolf', 'minion', 'ghost', 'hunter', 'villager', 'villager', 'villager', 'villager'];
    for (const [index, role] of roles.entries()) await setRole(index, role);
    let { phase } = (await act('game.beginNight')).view;
    while (phase === 'NIGHT') ({ phase } = (await act('night.next')).view);
    await act('night.confirm');
    const watcher = (await call<{ token: string }>('POST', `/api/rooms/${made.code}/spectate`, {}, { name: 'Gus' })).body;
    const headers = { 'x-spectator-token': watcher.token };
    const watching = async () => (await call<{ view: SpectatorView }>('GET', `/api/rooms/${made.code}/state`, headers)).body.view;
    const watcherSays = async (channel: string, text: string) =>
      (await call<Action<SpectatorView>>('POST', `/api/rooms/${made.code}/action`, headers, { event: 'chat.send', payload: { channel, text } })).body.ack.ok;
    return { ...made, watching, watcherSays };
  }

  it('shows the pack its own messages, and nobody else who is alive', async () => {
    const { as, see, act } = await atDay();
    expect((await see(0)).chat).toMatchObject({ read: ['all', 'wolves'], write: ['wolves', 'all'], closed: null });
    expect((await as(0, ...say('wolves', 'the seer is seat 6'))).ack.ok).toBe(true);
    expect((await as(5, ...say('all', 'good morning'))).ack.ok).toBe(true);
    expect(texts(await see(1))).toEqual(['wolves: the seer is seat 6', 'all: good morning']);
    for (const outsider of [2, 3, 4, 5]) {
      const view = await see(outsider);
      expect(texts(view)).toEqual(['all: good morning']);
      expect(JSON.stringify(view)).not.toContain('the seer is seat 6');
      expect(view.chat!.read).toEqual(['all']);
      expect((await as(outsider, ...say('wolves', 'hello?'))).ack.ok).toBe(false);
    }
    expect(texts((await act('client.sync')).view)).toEqual(['wolves: the seer is seat 6', 'all: good morning']);
    expect((await act('chat.send', { channel: 'wolves', text: 'boo' })).ack.ok).toBe(false);
  });

  it('closes for the village at night, but not for the pack or the moderator', async () => {
    const { as, see, act } = await atDay();
    await act('day.end');
    expect((await see(5)).chat).toMatchObject({ write: [], closed: 'night' });
    expect((await as(5, ...say('all', 'psst'))).ack).toEqual({ ok: false, error: 'You cannot write to them right now.' });
    expect((await as(0, ...say('all', 'psst'))).ack.ok).toBe(false);
    expect((await as(0, ...say('wolves', 'seat 6 tonight'))).ack.ok).toBe(true);
    expect((await act('chat.send', { channel: 'all', text: 'Sleep well.' })).ack.ok).toBe(true);
    expect(texts(await see(5))).toEqual(['all: Sleep well.']);
  });

  it('lets the dead read everything and write to each other, except the Ghost and a Hunter about to shoot', async () => {
    const { as, see, act, kill, players, watching, watcherSays } = await atDay();
    await as(0, ...say('wolves', 'we have them'));
    await kill(5);
    expect((await see(5)).chat).toMatchObject({ read: ['all', 'wolves', 'dead'], write: ['dead'], closed: 'out' });
    expect((await as(5, ...say('dead', 'Ada is a wolf!'))).ack.ok).toBe(true);
    for (const channel of ['all', 'wolves']) expect((await as(5, ...say(channel, 'boo'))).ack.ok).toBe(false);
    for (const living of [0, 1, 2]) expect(JSON.stringify(await see(living))).not.toContain('Ada is a wolf!');

    await kill(3);
    expect((await see(3)).chat).toMatchObject({ read: ['all'], write: [], closed: 'letters', messages: [] });
    await kill(4);
    expect((await see(4)).chat).toMatchObject({ read: ['all'], write: [], closed: 'shot', messages: [] });
    await act('hunter.shoot', { hunterId: players[4]!.id, targetId: null });
    expect(texts(await see(4))).toEqual(['wolves: we have them', 'dead: Ada is a wolf!']);

    // A watcher is one of them once the moderator has let them in, and nobody before.
    expect((await watching()).chat).toMatchObject({ read: ['all'], write: [], closed: 'watching', messages: [] });
    const spectatorId = (await act('client.sync')).view.spectators[0]!.id;
    await act('spectator.decide', { spectatorId, approve: true });
    expect(texts(await watching())).toHaveLength(2);
    expect(await watcherSays('dead', 'hi ghosts')).toBe(true);
    expect(await watcherSays('wolves', 'hi wolves')).toBe(false);
  });

  it('goes on after the game, where secrets stay with those who knew them', async () => {
    const { as, see, act, kill, setRole, watcherSays } = await atDay();
    await as(0, ...say('wolves', 'secret of the pack'));
    await kill(5);
    await as(5, ...say('dead', 'secret of the dead'));
    await act('moderator.override', { action: 'endGame', winner: 'draw' });
    for (const anyone of [0, 2, 3, 5]) expect((await see(anyone)).chat!.write).toEqual(['all']);
    expect(await watcherSays('all', 'good game')).toBe(true);
    expect(texts(await see(2))).toEqual(['all: good game']);
    expect(texts(await see(0))).toEqual(['wolves: secret of the pack', 'all: good game']);
    expect(texts(await see(5))).toEqual(['wolves: secret of the pack', 'dead: secret of the dead', 'all: good game']);

    // The next game starts without the old secrets, and with what everyone said.
    expect((await act('game.playAgain', { roleCounts: { werewolf: 1, villager: 8 }, spectatorIds: [] })).ack.ok).toBe(true);
    for (let index = 0; index < 9; index += 1) await setRole(index, index ? 'villager' : 'werewolf');
    await act('game.beginNight');
    expect(texts(await see(0))).toEqual(['all: good game']);
  });

  it('is open to everyone in the lobby, refuses what cannot be sent, and ends for someone who was removed', async () => {
    const { players, act, as, see } = await room();
    expect((await as(0, ...say('all', ' hi all '))).view.chat).toMatchObject({
      messages: [{ channel: 'all', name: 'Ada', text: 'hi all', senderId: players[0]!.id }],
    });
    expect((await act('chat.send', { channel: 'all', text: 'welcome' })).view.chat?.messages).toHaveLength(2);
    expect((await see(3)).chat?.messages.map(({ senderId }) => senderId)).toEqual([players[0]!.id, 'moderator']);
    for (const text of ['   ', 'a'.repeat(201), 7, undefined]) expect((await as(0, 'chat.send', { channel: 'all', text })).ack.ok).toBe(false);
    for (const channel of ['wolves', 'dead', 'lobby', undefined]) expect((await as(0, 'chat.send', { channel, text: 'x' })).ack.ok).toBe(false);
    const sent: boolean[] = [];
    for (let i = 0; i < 6; i += 1) sent.push((await as(1, ...say('all', `m${i}`))).ack.ok);
    expect(sent).toEqual([true, true, true, true, true, false]);
    await act('player.kick', { playerId: players[2]!.id });
    await as(2, ...say('all', 'let me in'));
    expect(JSON.stringify((await act('client.sync')).view.chat)).not.toContain('let me in');
  });
});

describe('back to the lobby', () => {
  const watch = async (code: string, name: string) => {
    const { token } = (await call<{ token: string }>('POST', `/api/rooms/${code}/spectate`, {}, { name })).body;
    const headers = { 'x-spectator-token': token };
    return async () => (await call<{ view?: SpectatorView; error?: string; playerId?: string }>('GET', `/api/rooms/${code}/state`, headers)).body;
  };

  it('puts a finished game away: everyone keeps their seat, and the room can be set up anew', async () => {
    const { code, players, act, as, see, start, kill, setRole } = await room();
    await start();
    for (let index = 0; index < 6; index += 1) await setRole(index, index ? 'villager' : 'werewolf');
    await act('game.beginNight');
    await kill(5);
    await as(5, 'chat.send', { channel: 'dead', text: 'Ada did it' });
    expect((await as(0, 'game.toLobby')).ack.ok).toBe(false);
    await act('moderator.override', { action: 'endGame', winner: 'village' });
    const played = (await stats()).totalGames;

    const { ack, view } = await act('game.toLobby');
    expect(ack).toMatchObject({ ok: true, phase: 'LOBBY' });
    expect(view).toMatchObject({ phase: 'LOBBY', canUndo: false, winner: null, log: [], chat: { read: ['all'], messages: [] } });
    expect(view.players.map(({ name, seatNo, alive, role }) => [name, seatNo, alive, role])).toEqual(NAMES.map((name, index) => [name, index + 1, true, null]));
    expect(await see(5)).toMatchObject({ phase: 'LOBBY', you: { name: 'Fay', alive: true, roleKey: null }, game: null, dayDeaths: [] });
    expect((await stats()).totalGames).toBe(played);
    expect((await act('game.toLobby')).ack).toEqual({ ok: false, error: 'There is no active game.' });
    expect((await act('moderator.override', { action: 'undo' })).ack.ok).toBe(false);

    // All that belongs to a lobby works again: joining, names, seats, settings and the start.
    expect((await call<{ joinable: boolean }>('GET', `/api/rooms/${code}`)).body.joinable).toBe(true);
    expect((await call<{ seatNo: number }>('POST', `/api/rooms/${code}/join`, {}, { name: 'Hal' })).body.seatNo).toBe(7);
    expect((await as(1, 'player.rename', { name: 'Benny' })).ack.ok).toBe(true);
    expect((await act('settings.update', { revealOnDeath: false })).ack.ok).toBe(true);
    const ids = (await act('client.sync')).view.players.map(({ id }) => id);
    expect((await act('lobby.reorder', { playerIds: [...ids].reverse() })).ack.ok).toBe(true);
    const next = await act('game.start', { roleCounts: { werewolf: 2, villager: 5 } });
    expect(next.view).toMatchObject({ phase: 'DEALING', round: 1, settings: { revealOnDeath: false } });
    expect(next.view.players[0]).toMatchObject({ name: 'Hal', seatNo: 1 });
    expect((await see(1)).you).toMatchObject({ name: 'Benny', alive: true });
    expect(players).toHaveLength(6);
  });

  it('stops a running game without counting it, and nothing that comes too late brings it back', async () => {
    const { act, as, see, start, setRole } = await room();
    await start();
    for (let index = 0; index < 6; index += 1) await setRole(index, index ? 'villager' : 'werewolf');
    await act('game.beginNight');
    const played = (await stats()).totalGames;
    const [stopped, ...late] = await Promise.all([act('game.toLobby'), as(0, 'night.action', { choice: 'identify' }), as(0, 'night.action', { choice: 'identify' })]);
    // One of them may have been first, and then the moderator just tries again.
    if (!stopped.ack.ok) expect((await act('game.toLobby')).ack.ok).toBe(true);
    expect(late).toHaveLength(2);
    expect((await as(0, 'night.action', { choice: 'identify' })).ack).toEqual({ ok: false, error: 'There is no active game.' });
    expect((await act('night.next')).ack.ok).toBe(false);
    for (const index of [0, 3]) expect((await see(index)).phase).toBe('LOBBY');
    expect((await stats()).totalGames).toBe(played);
  });

  it('leaves watchers watching until the moderator gives them a seat', async () => {
    const { code, act, start, as } = await room();
    await start();
    const [gus, other] = [await watch(code, 'Ada'), await watch(code, 'Ivo')];
    const seats = (await act('client.sync')).view.spectators;
    await act('spectator.decide', { spectatorId: seats[1]!.id, approve: true });
    expect((await act('spectator.seat', { spectatorId: seats[0]!.id })).ack).toEqual({ ok: false, error: 'Players can only be added in the lobby.' });
    await act('game.toLobby');
    expect((await gus()).view).toMatchObject({ phase: 'LOBBY', chat: { write: ['all'] }, game: null });
    expect((await other()).view).toMatchObject({ phase: 'LOBBY', roleAccess: 'pending' });

    expect((await as(0, 'spectator.seat', { spectatorId: seats[0]!.id })).ack.ok).toBe(false);
    const { ack, view } = await act('spectator.seat', { spectatorId: seats[0]!.id });
    expect(ack.ok).toBe(true);
    // Somebody here is called Ada already.
    expect(view.players.at(-1)).toMatchObject({ id: seats[0]!.id, name: 'Ada 2', seatNo: 7 });
    expect(view.spectators.map(({ name }) => name)).toEqual(['Ivo']);
    expect(await gus()).toMatchObject({ error: 'spectator_promoted', playerId: seats[0]!.id });
    expect((await act('spectator.seat', { spectatorId: seats[0]!.id })).ack).toEqual({ ok: false, error: 'Spectator not found.' });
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
    ], null);
    expect(view.games.map((entry) => entry.id)).toEqual(['2', '1']);
    expect(view.leaderboard).toEqual([
      { name: 'Mind', username: null, games: 2, wins: 2, survived: 2, awards: 2, topRole: 'seer' },
      { name: 'Nut', username: null, games: 2, wins: 1, survived: 2, awards: 0, topRole: 'villager' },
    ]);
  });
});

describe('the moderator’s own tools', () => {
  it('lists every room that is still there, for anyone with the password', async () => {
    type Rooms = { rooms: Array<{ code: string; phase: string; round: number; playerCount: number; auto: boolean }> };
    const listed = async (headers = host) => (await call<Rooms>('GET', '/api/moderator/rooms', headers)).body.rooms;
    const first = await room();
    const second = await room(['Ann']);
    await second.act('settings.update', { auto: true });
    await first.start();
    const other = await call<{ token: string }>('POST', '/api/moderator/auth', {}, { password: MODERATOR_PASSWORD });
    const rooms = await listed({ 'x-moderator-session': other.body.token });
    expect(rooms[0]).toMatchObject({ code: second.code, phase: 'LOBBY', round: 0, playerCount: 1, auto: true });
    expect(rooms.find(({ code }) => code === first.code)).toMatchObject({ phase: 'DEALING', playerCount: 6, auto: false });

    await first.act('game.toLobby');
    expect((await listed()).find(({ code }) => code === first.code)).toMatchObject({ phase: 'LOBBY', round: 0 });
    await first.act('room.leave');
    expect((await listed()).some(({ code }) => code === first.code)).toBe(false);
    expect((await call('GET', '/api/moderator/rooms')).status).toBe(403);
  });

  it('keeps role setups under a name, replaces them, and takes nothing that is not one', async () => {
    type Lineups = { lineups: Array<{ name: string; counts: Record<string, number> }> };
    const put = (body: unknown, headers = host) => call<Lineups & { error?: string }>('PUT', '/api/moderator/lineups', headers, body);
    const six = { werewolf: 2, seer: 1, villager: 3 };
    expect((await put({ name: ' Friday ', counts: { ...six, hunter: 0 } })).body.lineups).toEqual([{ name: 'Friday', counts: six }]);
    await put({ name: 'คืนวันเสาร์', counts: { ...six, villager: 4 } });
    const again = await put({ name: 'FRIDAY', counts: { ...six, villager: 5 } });
    expect(again.body.lineups).toHaveLength(2);
    expect(again.body.lineups.find(({ name }) => name === 'FRIDAY')!.counts.villager).toBe(5);
    for (const wrong of [{ name: '', counts: six }, { name: 'x'.repeat(25), counts: six }, { name: 'A', counts: { dragon: 5 } }, { name: 'A', counts: { seer: 2, villager: 4 } }, { name: 'A', counts: { villager: 4 } }, { name: 'A', counts: { villager: 21 } }, { name: 'A', counts: [] }, {}]) {
      expect((await put(wrong)).status).toBe(400);
    }
    expect((await put({ name: 'A', counts: six }, {})).status).toBe(403);
    for (let index = 0; index < 38; index += 1) await put({ name: `Lineup ${index}`, counts: six });
    expect((await put({ name: 'One too many', counts: six })).body.error).toBe('too_many_lineups');
    expect((await put({ name: 'Friday', counts: six })).status).toBe(200);
    const left = await call<Lineups>('DELETE', `/api/moderator/lineups/${encodeURIComponent('คืนวันเสาร์')}`, host);
    expect(left.body.lineups.some(({ name }) => name === 'คืนวันเสาร์')).toBe(false);
    expect((await call('DELETE', '/api/moderator/lineups/nothing', host)).status).toBe(404);
  });

  it('reminds a player, and not again and again', async () => {
    const { act, as, see, players } = await room();
    expect((await as(0, 'player.nudge', { playerId: players[1]!.id })).ack.ok).toBe(false);
    expect((await act('player.nudge', { playerId: 'nobody' })).ack.ok).toBe(false);
    await act('game.start', { roleCounts: { werewolf: 1, villager: 5 } });
    expect((await see(1)).nudgedAt).toBe(0);
    expect((await act('player.nudge', { playerId: players[1]!.id })).ack.ok).toBe(true);
    const { nudgedAt } = await see(1);
    expect(nudgedAt).toBeGreaterThan(Date.now() - 5000);
    expect((await see(2)).nudgedAt).toBe(0);
    expect((await act('player.nudge', { playerId: players[1]!.id })).ack.ok).toBe(true);
    expect((await see(1)).nudgedAt).toBe(nudgedAt);
  });
});

describe('leaving on your own', () => {
  it('gives the seat up, in the lobby and during a game', async () => {
    const { code, act, as, players } = await room();
    await as(1, 'player.leave');
    const names = async () => (await act('client.sync')).view.players.map(({ name, seatNo }) => `${seatNo} ${name}`);
    expect(await names()).toEqual(['1 Ada', '2 Cora', '3 Dex', '4 Eli', '5 Fay']);
    const knock = async (index: number) => (await call('GET', `/api/rooms/${code}/state`, players[index]!.headers)).status;
    expect(await knock(1)).toBe(403);
    // The name is free again at once.
    expect((await call('POST', `/api/rooms/${code}/join`, {}, { name: 'Ben' })).status).toBe(201);

    await act('game.start', { roleCounts: { werewolf: 1, villager: 5 } });
    await act('moderator.override', { action: 'setRole', playerId: players[5]!.id, roleKey: 'werewolf' });
    await act('moderator.override', { action: 'setRole', playerId: players[0]!.id, roleKey: 'villager' });
    await as(0, 'player.leave');
    expect(await names()).toEqual(['1 Cora', '2 Dex', '3 Eli', '4 Fay', '5 Ben']);
    expect(await knock(0)).toBe(403);
    expect(await knock(2)).toBe(200);
  });

  it('keeps the dead and everyone after the end in the story, but deals them no more cards', async () => {
    const { code, act, as, players, see, start, kill } = await room();
    await start();
    for (const index of [0, 1, 2, 3, 4, 5]) await act('moderator.override', { action: 'setRole', playerId: players[index]!.id, roleKey: index === 5 ? 'werewolf' : 'villager' });
    await act('game.beginNight');
    await kill(0);
    await as(0, 'player.leave');
    const left = async () => (await act('client.sync')).view.players.filter((player) => player.left).map(({ name }) => name);
    expect(await left()).toEqual(['Ada']);
    // They cannot be brought back to life, as nobody would be there.
    expect((await act('moderator.override', { action: 'revive', playerId: players[0]!.id })).ack).toMatchObject({ ok: false, error: 'That player has left.' });

    await act('moderator.override', { action: 'endGame', winner: 'village' });
    await as(1, 'player.leave');
    expect(await left()).toEqual(['Ada', 'Ben']);
    const { game } = await see(2);
    expect(game!.allRoles.map(({ name }) => name)).toEqual(NAMES);
    expect(game!.winnerPlayerIds).toContain(players[0]!.id);

    expect((await act('game.playAgain')).ack.ok).toBe(false);
    const sub = await call<{ spectatorId: string }>('POST', `/api/rooms/${code}/spectate`, {}, { name: 'Sub' });
    const next = await act('game.playAgain', { spectatorIds: [sub.body.spectatorId], roleCounts: { werewolf: 1, villager: 4 } });
    expect(next.view.players.map(({ name, seatNo }) => `${seatNo} ${name}`)).toEqual(['1 Cora', '2 Dex', '3 Eli', '4 Fay', '5 Sub']);
  });

  it('is not undone by going back a step', async () => {
    const { act, as, players, start } = await room();
    await start();
    for (const index of [0, 1, 2, 3, 4, 5]) await act('moderator.override', { action: 'setRole', playerId: players[index]!.id, roleKey: index === 5 ? 'werewolf' : 'villager' });
    await act('game.beginNight');
    await act('moderator.override', { action: 'kill', playerId: players[1]!.id });
    await as(0, 'player.leave');
    const { view } = await act('moderator.override', { action: 'undo' });
    expect(view.players.map(({ name, alive }) => [name, alive])).toEqual(NAMES.slice(1).map((name) => [name, true]));
  });
});

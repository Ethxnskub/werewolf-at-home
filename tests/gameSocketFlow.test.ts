import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as connectClient, type Socket } from 'socket.io-client';
import { MODERATOR_PASSWORD } from './moderatorPassword';

const tempDir = path.join(os.tmpdir(), `moonlit-village-sockets-${randomUUID()}`);

interface JoinedPlayer {
  id: string;
  name: string;
  token: string;
}

interface AckResult {
  ok: boolean;
  error?: string;
  phase?: string;
  resolved?: boolean;
}

interface StateSync {
  role: string;
  view: unknown;
}

let httpServer: typeof import('../server/index.js').httpServer;
let dbModule: typeof import('../server/db.js');
const openSockets: Socket[] = [];
let baseUrl = '';
let moderatorToken = '';

beforeAll(async () => {
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.DATA_DIR = tempDir;
  ({ httpServer } = await import('../server/index.js'));
  dbModule = await import('../server/db.js');
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Server did not bind a port.');
  baseUrl = `http://127.0.0.1:${address.port}`;
  const auth = await fetch(`${baseUrl}/api/moderator/auth`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: MODERATOR_PASSWORD }),
  });
  moderatorToken = ((await auth.json()) as { token: string }).token;
});

afterAll(async () => {
  for (const socket of openSockets) socket.close();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  try {
    await dbModule.db.close();
  } catch {
    // ignore close errors
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function postJson<T>(path: string, body: unknown): Promise<{ status: number; body: T }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-moderator-session': moderatorToken },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as T };
}

async function createRoomWithPlayers(count: number): Promise<{
  code: string;
  players: JoinedPlayer[];
}> {
  const room = await postJson<{ code: string }>('/api/rooms', {});
  expect(room.status).toBe(201);
  const players: JoinedPlayer[] = [];
  for (let index = 0; index < count; index += 1) {
    const name = `P${index + 1}`;
    const joined = await postJson<{ playerId: string; token: string }>(`/api/rooms/${room.body.code}/join`, { name });
    expect(joined.status).toBe(201);
    players.push({ id: joined.body.playerId, name, token: joined.body.token });
  }
  return { code: room.body.code, players };
}

function connect(auth: Record<string, unknown>): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connectClient(baseUrl, {
      auth,
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    openSockets.push(socket);
    const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 5000);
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

function ack<T extends AckResult = AckResult>(socket: Socket, event: string, payload: unknown = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No ack for ${event}`)), 4000);
    socket.emit(event, payload, (response: T) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

function nextState(socket: Socket, auth: Record<string, unknown>): Promise<StateSync> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('No state.sync')), 4000);
    socket.once('state.sync', (payload: StateSync) => {
      clearTimeout(timer);
      resolve(payload);
    });
    socket.emit('client.sync', auth, () => undefined);
  });
}

describe('socket permissions and game flow', () => {
  it('refuses moderator-only events sent from a player socket', async () => {
    const { code, players } = await createRoomWithPlayers(5);
    const moderator = await connect({ code, moderatorSession: moderatorToken });
    const player = await connect({ code, playerToken: players[0].token });
    expect((await ack(player, 'client.sync', { code, playerToken: players[0].token })).ok).toBe(true);

    const attempts: Array<[string, Record<string, unknown>]> = [
      ['game.start', { roleCounts: { werewolf: 1, villager: 4 } }],
      ['settings.update', { revealOnDeath: false }],
      ['lobby.reorder', { playerIds: players.map((entry) => entry.id) }],
      ['night.next', {}],
      ['night.confirm', {}],
      ['night.setDeaths', { deathIds: [] }],
      ['day.pause', { paused: true }],
      ['day.extend', { ms: 60000 }],
      ['day.end', {}],
      ['vote.resolve', {}],
      ['moderator.override', {}],
      ['history.restore', {}],
      ['player.kick', { playerId: players[1].id }],
      ['game.playAgain', {}],
    ];
    for (const [event, payload] of attempts) {
      const response = await ack(player, event, payload);
      expect(response.ok, `${event} should be refused for a player`).toBe(false);
      expect(response.error, `${event} error`).toBe('Only the moderator can do that.');
    }

    // The room is still in the lobby, so the refused game.start changed nothing.
    const started = await ack(moderator, 'game.start', { roleCounts: { werewolf: 1, villager: 4 } });
    expect(started.ok).toBe(true);
    moderator.close();
    player.close();
  });

  it('plays a night, a day vote, and kicks a player', async () => {
    const { code, players } = await createRoomWithPlayers(5);
    const moderator = await connect({ code, moderatorSession: moderatorToken });
    const playerSockets = await Promise.all(players.map((entry) => connect({ code, playerToken: entry.token })));

    const started = await ack(moderator, 'game.start', { roleCounts: { werewolf: 1, villager: 4 } });
    expect(started.ok).toBe(true);

    for (const socket of playerSockets) {
      expect((await ack(socket, 'player.ready', {})).ok).toBe(true);
    }

    let phase = 'DEALING';
    for (let attempt = 0; attempt < 15 && (phase === 'DEALING' || phase === 'NIGHT'); attempt += 1) {
      const state = await nextState(moderator, { code, moderatorSession: moderatorToken });
      const view = state.view as { phase: string };
      phase = view.phase;
      if (phase === 'NIGHT') {
        const next = await ack(moderator, 'night.next', {});
        expect(next.ok).toBe(true);
        phase = next.phase ?? phase;
      }
    }
    expect(phase).toBe('DAWN_REVIEW');

    const confirmed = await ack(moderator, 'night.confirm', {});
    expect(confirmed.ok).toBe(true);
    expect(confirmed.phase).toBe('DAY');

    const nominator = playerSockets[0];
    const seconder = playerSockets[2];
    const nominee = players[1];
    expect((await ack(nominator, 'nomination.make', { nomineeId: nominee.id })).ok).toBe(true);
    expect((await ack(seconder, 'nomination.second', {})).ok).toBe(true);

    for (let index = 0; index < playerSockets.length; index += 1) {
      const vote = await ack(playerSockets[index], 'vote.cast', { choice: 'live' });
      expect(vote.ok).toBe(true);
      expect(vote.resolved).toBe(index === playerSockets.length - 1);
    }
    const afterVote = (await nextState(moderator, { code, moderatorSession: moderatorToken })).view as { phase: string };
    expect(afterVote.phase).toBe('DAY');
    expect((await ack(moderator, 'day.end', {})).ok).toBe(true);
    const afterDayEnd = (await nextState(moderator, { code, moderatorSession: moderatorToken })).view as { phase: string };
    expect(afterDayEnd.phase).toBe('NIGHT');

    const kickedPlayer = playerSockets[4];
    const kickedEvent = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('No player.kicked event')), 4000);
      kickedPlayer.once('player.kicked', () => {
        clearTimeout(timer);
        resolve();
      });
    });
    const kicked = await ack(moderator, 'player.kick', { playerId: players[4].id });
    expect(kicked.ok).toBe(true);
    await kickedEvent;

    for (const socket of playerSockets) socket.close();
    moderator.close();
  });

  it('kicks a player from the lobby and frees the seat', async () => {
    const { code, players } = await createRoomWithPlayers(3);
    const moderator = await connect({ code, moderatorSession: moderatorToken });
    const kickedPlayer = await connect({ code, playerToken: players[1].token });

    const kicked = await ack(moderator, 'player.kick', { playerId: players[1].id });
    expect(kicked.ok).toBe(true);
    const rejoined = await postJson<{ playerId?: string }>(`/api/rooms/${code}/join`, { name: players[1].name });
    expect(rejoined.status).toBe(201);

    kickedPlayer.close();
    moderator.close();
  });

  it('refuses night and vote actions from a spectator socket', async () => {
    const { code, players } = await createRoomWithPlayers(5);
    const moderator = await connect({ code, moderatorSession: moderatorToken });
    expect((await ack(moderator, 'game.start', { roleCounts: { werewolf: 1, villager: 4 } })).ok).toBe(true);
    const spectatorJoin = await postJson<{ spectatorId: string; token: string }>(`/api/rooms/${code}/spectate`, {
      name: 'Watcher',
    });
    expect(spectatorJoin.status).toBe(201);
    const spectator = await connect({ code, spectatorToken: spectatorJoin.body.token });

    expect((await ack(spectator, 'night.action', { kind: 'pack', targetId: players[0].id })).ok).toBe(false);
    expect((await ack(spectator, 'vote.cast', { choice: 'die' })).ok).toBe(false);
    expect((await ack(spectator, 'nomination.make', { nomineeId: players[0].id })).ok).toBe(false);

    spectator.close();
    moderator.close();
  });

  it('deletes the room when the moderator leaves it', async () => {
    const { code, players } = await createRoomWithPlayers(3);
    const moderator = await connect({ code, moderatorSession: moderatorToken });
    const player = await connect({ code, playerToken: players[0].token });
    const closed = new Promise<void>((resolve) => player.once('room.closed', () => resolve()));

    expect((await ack(moderator, 'room.leave')).ok).toBe(true);
    await closed;
    const lookup = await fetch(`${baseUrl}/api/rooms/${code}`);
    expect(lookup.status).toBe(404);
    const rejoin = await postJson<{ error?: string }>(`/api/rooms/${code}/join`, { name: 'Late' });
    expect(rejoin.status).toBe(404);

    player.close();
    moderator.close();
  });

  it('keeps the room when the moderator socket drops', async () => {
    const { get, run } = dbModule;
    const { code, players } = await createRoomWithPlayers(1);
    const awayFlag = async (): Promise<unknown> => {
      const response = await fetch(`${baseUrl}/api/rooms/${code}/state`, {
        headers: { 'x-player-token': players[0].token },
      });
      expect(response.status).toBe(200);
      return ((await response.json()) as { moderatorAway?: unknown }).moderatorAway;
    };
    const longAgo = Date.now() - 60 * 60 * 1000;
    const moderator = await connect({ code, moderatorSession: moderatorToken });
    await ack(moderator, 'client.sync');
    await run('UPDATE rooms SET moderator_seen_at = ? WHERE code = ?', longAgo, code);
    expect(await awayFlag()).toBe(false);

    moderator.close();
    await vi.waitFor(async () => {
      const row = await get<{ seen: number }>('SELECT moderator_seen_at AS seen FROM rooms WHERE code = ?', code);
      expect(Number(row?.seen)).toBeGreaterThan(longAgo);
    });
    await run('UPDATE rooms SET moderator_seen_at = ? WHERE code = ?', longAgo, code);
    expect(await awayFlag()).toBe(true);
  });

  it('rejects a socket that presents a bad moderator session', async () => {
    const { code } = await createRoomWithPlayers(1);
    const bad = await connect({ code, moderatorSession: 'not-a-session' });
    const sync = await ack(bad, 'client.sync', { code, moderatorSession: 'not-a-session' });
    expect(sync.ok).toBe(false);
    bad.close();
  });
});

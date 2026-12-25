import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GameState, GamePlayer } from '../server/game/types.js';

const tempDir = path.join(os.tmpdir(), `moonlit-village-store-${randomUUID()}`);

let store: typeof import('../server/store.js');
let dbModule: typeof import('../server/db.js');
let db: typeof import('../server/db.js').db;

function makeGameState(
  id: string,
  roomId: string,
  roomCode: string,
  players: Array<{ id: string; name: string; seatNo: number; role: string }>,
  updatedAt = 1000,
): GameState {
  const gamePlayers: GamePlayer[] = players.map((player) => ({
    id: player.id,
    name: player.name,
    seatNo: player.seatNo,
    connected: true,
    language: 'en',
    tokenHash: 'hash',
    role: player.role,
    originalRole: player.role,
    alive: true,
    ready: true,
    flags: {},
  }));
  return {
    id,
    roomId,
    roomCode,
    phase: 'NIGHT',
    round: 1,
    players: gamePlayers,
    roleCounts: {},
    settings: { revealOnDeath: true, amuletOn: false },
    night: {
      steps: [],
      currentIndex: 0,
      actions: {
        'night:pack': { actorId: players[1]?.id ?? '', kind: 'pack', targetId: players[0]?.id ?? '' },
        'night:seer': { actorId: players[2]?.id ?? '', kind: 'seer', targetId: players[1]?.id ?? '' },
      },
      packTargets: [players[0]?.id ?? ''],
    },
    day: null,
    lovers: null,
    cultMembers: [],
    amulet: null,
    pendingVampireKill: null,
    packVictimsNextNight: 0,
    packBlockedNextNight: false,
    alphaConvertAvailable: false,
    extraWinners: [],
    winner: null,
    winners: [],
    endedReason: null,
    endedReasonTh: null,
    pendingHunterShot: null,
    log: [
      { id: `${id}:log:1`, at: 500, type: 'game.started', detail: { round: 1 } },
      { id: `${id}:log:2`, at: 600, type: 'night.started', detail: { round: 1 } },
    ],
    createdAt: 100,
    updatedAt,
  };
}

beforeAll(async () => {
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.DATA_DIR = tempDir;
  store = await import('../server/store.js');
  dbModule = await import('../server/db.js');
  db = dbModule.db;
});

afterAll(async () => {
  try {
    await db.close();
  } catch {
    // ignore close errors
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('rooms', () => {
  it('creates a room with a 6-digit code', async () => {
    const { room } = await store.createRoom({ revealOnDeath: false, amuletOn: true });
    expect(room.code).toMatch(/^\d{6}$/);
    expect(room.status).toBe('LOBBY');
    expect(room.revealOnDeath).toBe(false);
    expect(room.amuletOn).toBe(true);
    expect(room.expiresAt - room.createdAt).toBe(24 * 60 * 60 * 1000);

    expect((await store.getRoomById(room.id))?.code).toBe(room.code);
    expect((await store.getRoomByCode(room.code))?.id).toBe(room.id);

    const updated = await store.updateRoomSettings(room.id, { revealOnDeath: true, amuletOn: false });
    expect(updated?.revealOnDeath).toBe(true);
    expect(updated?.amuletOn).toBe(false);

    expect((await store.updateRoomStatus(room.id, 'NIGHT'))?.status).toBe('NIGHT');
    expect((await store.listActiveRooms()).some((entry) => entry.id === room.id)).toBe(true);
    expect((await store.listActiveRooms({ playingOnly: true })).some((entry) => entry.id === room.id)).toBe(true);

    const lobbyRoom = (await store.createRoom()).room;
    expect((await store.listActiveRooms({ playingOnly: true })).some((entry) => entry.id === lobbyRoom.id)).toBe(false);
  });
});

describe('players', () => {
  it('creates 20 players, looks them up, and reorders seats', async () => {
    const { room } = await store.createRoom();
    const created: Array<{ id: string; token: string }> = [];
    for (let i = 1; i <= 20; i += 1) {
      const { player, token } = await store.createPlayer(room.id, `Player ${i}`, i % 2 === 0 ? 'th' : 'en');
      created.push({ id: player.id, token });
    }
    const players = await store.listPlayers(room.id);
    expect(players).toHaveLength(20);
    expect(players.map((player) => player.seatNo)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(players[1]?.language).toBe('th');
    expect(players.every((player) => player.connected === false)).toBe(true);

    await expect(store.createPlayer(room.id, 'player 3', 'en')).rejects.toThrow('NAME_TAKEN');

    const found = await store.findPlayerByName(room.id, '  PLAYER 5 ');
    expect(found?.id).toBe(players[4]?.id);
    expect(await store.findPlayerByName(room.id, 'Nobody')).toBeUndefined();

    const byToken = await store.getPlayerByToken(room.id, created[6]!.token);
    expect(byToken?.id).toBe(players[6]?.id);
    expect(await store.getPlayerByToken(room.id, 'bad-token')).toBeUndefined();

    const connected = await store.setPlayerConnected(players[0]!.id, true);
    expect(connected?.connected).toBe(true);
    expect((await store.setPlayerLanguage(players[0]!.id, 'th'))?.language).toBe('th');

    const reversed = [...players].reverse().map((player) => player.id);
    expect(await store.reorderPlayers(room.id, reversed)).toBe(true);
    const reordered = await store.listPlayers(room.id);
    expect(reordered.map((player) => player.id)).toEqual(reversed);
    expect(reordered.map((player) => player.seatNo)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));

    expect(await store.reorderPlayers(room.id, reversed.slice(0, 19))).toBe(false);
    expect(await store.reorderPlayers(room.id, [...reversed.slice(0, 19), reversed[0]!])).toBe(false);
    expect(await store.reorderPlayers(room.id, [...reversed.slice(0, 19), 'unknown'])).toBe(false);
    expect((await store.listPlayers(room.id)).map((player) => player.id)).toEqual(reversed);
  });
});

describe('game state persistence', () => {
  it('saves and loads game state, assignments, logs, and actions idempotently', async () => {
    const { room } = await store.createRoom();
    const players: Array<{ id: string; name: string }> = [];
    for (let i = 0; i < 5; i += 1) {
      players.push((await store.createPlayer(room.id, `G${i + 1}`, 'en')).player);
    }
    const state = makeGameState('game-1', room.id, room.code, [
      { id: players[0]!.id, name: players[0]!.name, seatNo: 1, role: 'villager' },
      { id: players[1]!.id, name: players[1]!.name, seatNo: 2, role: 'werewolf' },
      { id: players[2]!.id, name: players[2]!.name, seatNo: 3, role: 'seer' },
      { id: players[3]!.id, name: players[3]!.name, seatNo: 4, role: 'minion' },
      { id: players[4]!.id, name: players[4]!.name, seatNo: 5, role: 'tanner' },
    ]);

    await store.saveGameState(state);
    await store.saveGameState(state);

    const loaded = await store.loadGameForRoom(room.id);
    expect(loaded).toEqual(state);

    const assignments = (await db.execute(
      'SELECT player_id, role_key, team, alive FROM assignments WHERE game_id = ? ORDER BY player_id',
      'game-1',
    )).rows as unknown as Array<{ player_id: string; role_key: string; team: string; alive: number }>;
    expect(assignments).toHaveLength(5);
    expect(assignments.find((row) => row.player_id === players[1]!.id)?.team).toBe('wolf');
    expect(assignments.find((row) => row.player_id === players[4]!.id)?.team).toBe('solo');

    const logs = (await db.execute('SELECT id FROM log_entries WHERE game_id = ? ORDER BY time', 'game-1'))
      .rows as unknown as Array<{ id: string }>;
    expect(logs.map((row) => row.id)).toEqual(['game-1:log:1', 'game-1:log:2']);

    const actions = (await db.execute(
      'SELECT id, actor_id, type, target_id FROM actions WHERE game_id = ? ORDER BY id',
      'game-1',
    )).rows as unknown as Array<{ id: string; actor_id: string; type: string; target_id: string | null }>;
    expect(actions.map((row) => row.id)).toEqual(['game-1:1:night:pack', 'game-1:1:night:seer']);
    expect(actions[0]?.type).toBe('pack');

    state.phase = 'DAY';
    state.round = 2;
    state.night = null;
    state.updatedAt = 2000;
    await store.saveGameState(state);
    expect((await store.loadGameForRoom(room.id))?.phase).toBe('DAY');

    const second = makeGameState('game-2', room.id, room.code, [
      { id: players[0]!.id, name: players[0]!.name, seatNo: 1, role: 'villager' },
    ], 3000);
    await store.saveGameState(second);
    expect((await store.loadGameForRoom(room.id))?.id).toBe('game-2');
  });

  it('saves, loads, and deletes snapshots in order', async () => {
    const { room } = await store.createRoom();
    const players: Array<{ id: string; name: string }> = [];
    for (let i = 0; i < 5; i += 1) {
      players.push((await store.createPlayer(room.id, `S${i + 1}`, 'en')).player);
    }
    const state = makeGameState('snap-game', room.id, room.code, [
      { id: players[0]!.id, name: players[0]!.name, seatNo: 1, role: 'villager' },
      { id: players[1]!.id, name: players[1]!.name, seatNo: 2, role: 'werewolf' },
      { id: players[2]!.id, name: players[2]!.name, seatNo: 3, role: 'seer' },
    ]);
    await store.saveGameState(state);
    expect(await store.hasSnapshot('snap-game')).toBe(false);
    expect(await store.loadLatestSnapshot('snap-game')).toBeUndefined();

    await store.saveSnapshot(state);
    expect(await store.hasSnapshot('snap-game')).toBe(true);
    expect(await store.loadLatestSnapshot('snap-game')).toEqual(state);

    state.phase = 'DAY';
    state.updatedAt = 2000;
    await store.saveGameState(state);
    expect((await store.loadGameForRoom(room.id))?.phase).toBe('DAY');
    expect((await store.loadLatestSnapshot('snap-game'))?.phase).toBe('NIGHT');

    await store.saveSnapshot(state);
    expect((await store.loadLatestSnapshot('snap-game'))?.phase).toBe('DAY');

    await store.deleteLatestSnapshot('snap-game');
    expect((await store.loadLatestSnapshot('snap-game'))?.phase).toBe('NIGHT');
    expect(await store.hasSnapshot('snap-game')).toBe(true);

    await store.deleteLatestSnapshot('snap-game');
    expect(await store.hasSnapshot('snap-game')).toBe(false);
    expect(await store.loadLatestSnapshot('snap-game')).toBeUndefined();
    await store.deleteLatestSnapshot('snap-game');
  });

  it('creates a snapshot even when no game row was saved yet', async () => {
    const { room } = await store.createRoom();
    const state = makeGameState('unsaved-game', room.id, room.code, [], 5000);
    await store.saveSnapshot(state);
    expect(await store.loadLatestSnapshot('unsaved-game')).toEqual(state);
  });
});

describe('reconnect requests', () => {
  it('approves a request, rotates the player token, and reveals the issued token once', async () => {
    const { room } = await store.createRoom();
    const { player, token: oldToken } = await store.createPlayer(room.id, 'Alice', 'en');
    const request = await store.createReconnectRequest(room.id, 'alice', 'th');
    expect(request.status).toBe('pending');
    expect((await store.listReconnectRequests(room.id)).map((entry) => entry.id)).toEqual([request.id]);

    const approved = await store.approveReconnectRequest(request.id);
    expect(approved).toBeDefined();
    expect(approved?.player.id).toBe(player.id);
    expect(approved?.token).not.toBe(oldToken);
    expect(approved?.request.status).toBe('approved');
    expect(approved?.request.issuedToken).toBe(approved?.token);
    expect(await store.getPlayerByToken(room.id, oldToken)).toBeUndefined();
    expect((await store.getPlayerByToken(room.id, approved!.token))?.id).toBe(player.id);
    expect(await store.listReconnectRequests(room.id)).toHaveLength(0);

    const firstPoll = await store.getReconnectRequest(room.id, request.id);
    expect(firstPoll).toEqual({ id: request.id, status: 'approved', playerId: player.id, token: approved!.token });
    const secondPoll = await store.getReconnectRequest(room.id, request.id);
    expect(secondPoll).toEqual({ id: request.id, status: 'approved', playerId: player.id });
    expect(await store.getReconnectRequest(room.id, 'missing')).toBeUndefined();
    expect(await store.approveReconnectRequest(request.id)).toBeUndefined();
  });

  it('denies a request without rotating the token and supports direct rotation', async () => {
    const { room } = await store.createRoom();
    const { player, token } = await store.createPlayer(room.id, 'Bob', 'en');
    const request = await store.createReconnectRequest(room.id, 'Bob', 'en');
    const denied = await store.denyReconnectRequest(request.id);
    expect(denied?.status).toBe('denied');
    expect(await store.approveReconnectRequest(request.id)).toBeUndefined();
    expect((await store.getPlayerByToken(room.id, token))?.id).toBe(player.id);
    expect(await store.getReconnectRequest(room.id, request.id)).toEqual({ id: request.id, status: 'denied', playerId: player.id });

    const rotated = await store.rotatePlayerToken(room.id, 'bob');
    expect(rotated?.player.id).toBe(player.id);
    expect(rotated?.token).not.toBe(token);
    expect(await store.getPlayerByToken(room.id, token)).toBeUndefined();
    expect((await store.getPlayerByToken(room.id, rotated!.token))?.id).toBe(player.id);
    expect(await store.rotatePlayerToken(room.id, 'Nobody')).toBeUndefined();
  });
});

describe('pruning', () => {
  it('removes expired rooms and stale reconnect requests', async () => {
    const { room: expiredRoom } = await store.createRoom();
    await store.createPlayer(expiredRoom.id, 'Old Player', 'en');
    const oldRequest = await store.createReconnectRequest(expiredRoom.id, 'Old Player', 'en');
    await db.execute('UPDATE rooms SET expires_at = ? WHERE id = ?', Date.now() - 2 * 24 * 60 * 60 * 1000, expiredRoom.id);

    const { room: activeRoom } = await store.createRoom();
    await store.createPlayer(activeRoom.id, 'Active Player', 'en');
    const staleRequest = await store.createReconnectRequest(activeRoom.id, 'Active Player', 'en');
    const freshRequest = await store.createReconnectRequest(activeRoom.id, 'Active Player', 'en');
    await db.execute(
      'UPDATE reconnect_requests SET created_at = ? WHERE id = ?',
      Date.now() - 2 * 24 * 60 * 60 * 1000,
      staleRequest.id,
    );

    await store.pruneExpiredRooms();

    expect(await store.getRoomById(expiredRoom.id)).toBeUndefined();
    expect(await store.listPlayers(expiredRoom.id)).toHaveLength(0);
    expect(await store.getReconnectRequest(expiredRoom.id, oldRequest.id)).toBeUndefined();
    expect(await store.getRoomById(activeRoom.id)).toBeDefined();
    const pending = (await store.listReconnectRequests(activeRoom.id)).map((entry) => entry.id);
    expect(pending).toContain(freshRequest.id);
    expect(pending).not.toContain(staleRequest.id);
  });
});

describe('spectators and history', () => {
  it('creates spectators and verifies their tokens', async () => {
    const { room } = await store.createRoom();
    const { spectator, token } = await store.createSpectator(room.id, '  Watcher  ', 'en');
    expect(spectator.name).toBe('Watcher');
    expect(spectator.roomId).toBe(room.id);
    expect((await store.listSpectators(room.id)).map((entry) => entry.id)).toContain(spectator.id);
    expect((await store.getSpectatorByToken(room.id, token))?.id).toBe(spectator.id);
    expect(await store.getSpectatorByToken(room.id, 'bad-token')).toBeUndefined();
  });

  it('lists snapshots with round metadata and restores by id', async () => {
    const { room } = await store.createRoom();
    const state = makeGameState('game-history', room.id, room.code, [
      { id: 'p1', name: 'One', seatNo: 1, role: 'villager' },
      { id: 'p2', name: 'Two', seatNo: 2, role: 'werewolf' },
    ]);
    await store.saveGameState(state);
    await store.saveSnapshot(state, 'start');
    const afterCast = { ...state, round: 2 };
    await store.saveGameState(afterCast);
    await store.saveSnapshot(afterCast);

    const snapshots = await store.listSnapshots(state.id);
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0]?.round).toBe(2);
    const first = snapshots.find((entry) => entry.round === 1)!;
    expect((await store.loadSnapshot(state.id, first.id))?.round).toBe(1);
    await store.deleteSnapshotsFrom(state.id, snapshots[0]!.seq);
    expect((await store.listSnapshots(state.id)).map((entry) => entry.id)).toEqual([first.id]);
  });

  it('deletes idle rooms older than the idle TTL and returns their ids', async () => {
    const { room } = await store.createRoom();
    await db.execute(
      'UPDATE rooms SET created_at = ? WHERE id = ?',
      Date.now() - dbModule.ROOM_IDLE_TTL_MS - 1000,
      room.id,
    );
    const removed = await store.pruneExpiredRooms();
    expect(removed).toContain(room.id);
    expect(await store.getRoomById(room.id)).toBeUndefined();
  });
});

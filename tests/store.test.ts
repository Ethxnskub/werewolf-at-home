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

afterAll(() => {
  try {
    db.close();
  } catch {
    // ignore close errors
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('rooms', () => {
  it('creates a room with a 6-digit code', () => {
    const { room } = store.createRoom({ revealOnDeath: false, amuletOn: true });
    expect(room.code).toMatch(/^\d{6}$/);
    expect(room.status).toBe('LOBBY');
    expect(room.revealOnDeath).toBe(false);
    expect(room.amuletOn).toBe(true);
    expect(room.expiresAt - room.createdAt).toBe(24 * 60 * 60 * 1000);

    expect(store.getRoomById(room.id)?.code).toBe(room.code);
    expect(store.getRoomByCode(room.code)?.id).toBe(room.id);

    const updated = store.updateRoomSettings(room.id, { revealOnDeath: true, amuletOn: false });
    expect(updated?.revealOnDeath).toBe(true);
    expect(updated?.amuletOn).toBe(false);

    expect(store.updateRoomStatus(room.id, 'NIGHT')?.status).toBe('NIGHT');
    expect(store.listActiveRooms().some((entry) => entry.id === room.id)).toBe(true);
    expect(store.listActiveRooms({ playingOnly: true }).some((entry) => entry.id === room.id)).toBe(true);

    const lobbyRoom = store.createRoom().room;
    expect(store.listActiveRooms({ playingOnly: true }).some((entry) => entry.id === lobbyRoom.id)).toBe(false);
  });
});

describe('players', () => {
  it('creates 20 players, looks them up, and reorders seats', () => {
    const { room } = store.createRoom();
    const created: Array<{ id: string; token: string }> = [];
    for (let i = 1; i <= 20; i += 1) {
      const { player, token } = store.createPlayer(room.id, `Player ${i}`, i % 2 === 0 ? 'th' : 'en');
      created.push({ id: player.id, token });
    }
    const players = store.listPlayers(room.id);
    expect(players).toHaveLength(20);
    expect(players.map((player) => player.seatNo)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(players[1]?.language).toBe('th');
    expect(players.every((player) => player.connected === false)).toBe(true);

    expect(() => store.createPlayer(room.id, 'player 3', 'en')).toThrow('NAME_TAKEN');

    const found = store.findPlayerByName(room.id, '  PLAYER 5 ');
    expect(found?.id).toBe(players[4]?.id);
    expect(store.findPlayerByName(room.id, 'Nobody')).toBeUndefined();

    const byToken = store.getPlayerByToken(room.id, created[6]!.token);
    expect(byToken?.id).toBe(players[6]?.id);
    expect(store.getPlayerByToken(room.id, 'bad-token')).toBeUndefined();

    const connected = store.setPlayerConnected(players[0]!.id, true);
    expect(connected?.connected).toBe(true);
    expect(store.setPlayerLanguage(players[0]!.id, 'th')?.language).toBe('th');

    const reversed = [...players].reverse().map((player) => player.id);
    expect(store.reorderPlayers(room.id, reversed)).toBe(true);
    const reordered = store.listPlayers(room.id);
    expect(reordered.map((player) => player.id)).toEqual(reversed);
    expect(reordered.map((player) => player.seatNo)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));

    expect(store.reorderPlayers(room.id, reversed.slice(0, 19))).toBe(false);
    expect(store.reorderPlayers(room.id, [...reversed.slice(0, 19), reversed[0]!])).toBe(false);
    expect(store.reorderPlayers(room.id, [...reversed.slice(0, 19), 'unknown'])).toBe(false);
    expect(store.listPlayers(room.id).map((player) => player.id)).toEqual(reversed);
  });
});

describe('game state persistence', () => {
  it('saves and loads game state, assignments, logs, and actions idempotently', () => {
    const { room } = store.createRoom();
    const players = Array.from({ length: 5 }, (_, i) => store.createPlayer(room.id, `G${i + 1}`, 'en').player);
    const state = makeGameState('game-1', room.id, room.code, [
      { id: players[0]!.id, name: players[0]!.name, seatNo: 1, role: 'villager' },
      { id: players[1]!.id, name: players[1]!.name, seatNo: 2, role: 'werewolf' },
      { id: players[2]!.id, name: players[2]!.name, seatNo: 3, role: 'seer' },
      { id: players[3]!.id, name: players[3]!.name, seatNo: 4, role: 'minion' },
      { id: players[4]!.id, name: players[4]!.name, seatNo: 5, role: 'tanner' },
    ]);

    store.saveGameState(state);
    store.saveGameState(state);

    const loaded = store.loadGameForRoom(room.id);
    expect(loaded).toEqual(state);

    const assignments = db
      .prepare('SELECT player_id, role_key, team, alive FROM assignments WHERE game_id = ? ORDER BY player_id')
      .all('game-1') as Array<{ player_id: string; role_key: string; team: string; alive: number }>;
    expect(assignments).toHaveLength(5);
    expect(assignments.find((row) => row.player_id === players[1]!.id)?.team).toBe('wolf');
    expect(assignments.find((row) => row.player_id === players[4]!.id)?.team).toBe('solo');

    const logs = db.prepare('SELECT id FROM log_entries WHERE game_id = ? ORDER BY time').all('game-1') as Array<{
      id: string;
    }>;
    expect(logs.map((row) => row.id)).toEqual(['game-1:log:1', 'game-1:log:2']);

    const actions = db
      .prepare('SELECT id, actor_id, type, target_id FROM actions WHERE game_id = ? ORDER BY id')
      .all('game-1') as Array<{ id: string; actor_id: string; type: string; target_id: string | null }>;
    expect(actions.map((row) => row.id)).toEqual(['game-1:1:night:pack', 'game-1:1:night:seer']);
    expect(actions[0]?.type).toBe('pack');

    state.phase = 'DAY';
    state.round = 2;
    state.night = null;
    state.updatedAt = 2000;
    store.saveGameState(state);
    expect(store.loadGameForRoom(room.id)?.phase).toBe('DAY');

    const second = makeGameState('game-2', room.id, room.code, [
      { id: players[0]!.id, name: players[0]!.name, seatNo: 1, role: 'villager' },
    ], 3000);
    store.saveGameState(second);
    expect(store.loadGameForRoom(room.id)?.id).toBe('game-2');
  });

  it('saves, loads, and deletes snapshots in order', () => {
    const { room } = store.createRoom();
    const players = Array.from({ length: 5 }, (_, i) => store.createPlayer(room.id, `S${i + 1}`, 'en').player);
    const state = makeGameState('snap-game', room.id, room.code, [
      { id: players[0]!.id, name: players[0]!.name, seatNo: 1, role: 'villager' },
      { id: players[1]!.id, name: players[1]!.name, seatNo: 2, role: 'werewolf' },
      { id: players[2]!.id, name: players[2]!.name, seatNo: 3, role: 'seer' },
    ]);
    store.saveGameState(state);
    expect(store.hasSnapshot('snap-game')).toBe(false);
    expect(store.loadLatestSnapshot('snap-game')).toBeUndefined();

    store.saveSnapshot(state);
    expect(store.hasSnapshot('snap-game')).toBe(true);
    expect(store.loadLatestSnapshot('snap-game')).toEqual(state);

    state.phase = 'DAY';
    state.updatedAt = 2000;
    store.saveGameState(state);
    expect(store.loadGameForRoom(room.id)?.phase).toBe('DAY');
    expect(store.loadLatestSnapshot('snap-game')?.phase).toBe('NIGHT');

    store.saveSnapshot(state);
    expect(store.loadLatestSnapshot('snap-game')?.phase).toBe('DAY');

    store.deleteLatestSnapshot('snap-game');
    expect(store.loadLatestSnapshot('snap-game')?.phase).toBe('NIGHT');
    expect(store.hasSnapshot('snap-game')).toBe(true);

    store.deleteLatestSnapshot('snap-game');
    expect(store.hasSnapshot('snap-game')).toBe(false);
    expect(store.loadLatestSnapshot('snap-game')).toBeUndefined();
    store.deleteLatestSnapshot('snap-game');
  });

  it('creates a snapshot even when no game row was saved yet', () => {
    const { room } = store.createRoom();
    const state = makeGameState('unsaved-game', room.id, room.code, [], 5000);
    store.saveSnapshot(state);
    expect(store.loadLatestSnapshot('unsaved-game')).toEqual(state);
  });
});

describe('reconnect requests', () => {
  it('approves a request, rotates the player token, and reveals the issued token once', () => {
    const { room } = store.createRoom();
    const { player, token: oldToken } = store.createPlayer(room.id, 'Alice', 'en');
    const request = store.createReconnectRequest(room.id, 'alice', 'th');
    expect(request.status).toBe('pending');
    expect(store.listReconnectRequests(room.id).map((entry) => entry.id)).toEqual([request.id]);

    const approved = store.approveReconnectRequest(request.id);
    expect(approved).toBeDefined();
    expect(approved?.player.id).toBe(player.id);
    expect(approved?.token).not.toBe(oldToken);
    expect(approved?.request.status).toBe('approved');
    expect(approved?.request.issuedToken).toBe(approved?.token);
    expect(store.getPlayerByToken(room.id, oldToken)).toBeUndefined();
    expect(store.getPlayerByToken(room.id, approved!.token)?.id).toBe(player.id);
    expect(store.listReconnectRequests(room.id)).toHaveLength(0);

    const firstPoll = store.getReconnectRequest(room.id, request.id);
    expect(firstPoll).toEqual({ id: request.id, status: 'approved', playerId: player.id, token: approved!.token });
    const secondPoll = store.getReconnectRequest(room.id, request.id);
    expect(secondPoll).toEqual({ id: request.id, status: 'approved', playerId: player.id });
    expect(store.getReconnectRequest(room.id, 'missing')).toBeUndefined();
    expect(store.approveReconnectRequest(request.id)).toBeUndefined();
  });

  it('denies a request without rotating the token and supports direct rotation', () => {
    const { room } = store.createRoom();
    const { player, token } = store.createPlayer(room.id, 'Bob', 'en');
    const request = store.createReconnectRequest(room.id, 'Bob', 'en');
    const denied = store.denyReconnectRequest(request.id);
    expect(denied?.status).toBe('denied');
    expect(store.approveReconnectRequest(request.id)).toBeUndefined();
    expect(store.getPlayerByToken(room.id, token)?.id).toBe(player.id);
    expect(store.getReconnectRequest(room.id, request.id)).toEqual({ id: request.id, status: 'denied', playerId: player.id });

    const rotated = store.rotatePlayerToken(room.id, 'bob');
    expect(rotated?.player.id).toBe(player.id);
    expect(rotated?.token).not.toBe(token);
    expect(store.getPlayerByToken(room.id, token)).toBeUndefined();
    expect(store.getPlayerByToken(room.id, rotated!.token)?.id).toBe(player.id);
    expect(store.rotatePlayerToken(room.id, 'Nobody')).toBeUndefined();
  });
});

describe('pruning', () => {
  it('removes expired rooms and stale reconnect requests', () => {
    const { room: expiredRoom } = store.createRoom();
    store.createPlayer(expiredRoom.id, 'Old Player', 'en');
    const oldRequest = store.createReconnectRequest(expiredRoom.id, 'Old Player', 'en');
    db.prepare('UPDATE rooms SET expires_at = ? WHERE id = ?').run(
      Date.now() - 2 * 24 * 60 * 60 * 1000,
      expiredRoom.id,
    );

    const { room: activeRoom } = store.createRoom();
    store.createPlayer(activeRoom.id, 'Active Player', 'en');
    const staleRequest = store.createReconnectRequest(activeRoom.id, 'Active Player', 'en');
    const freshRequest = store.createReconnectRequest(activeRoom.id, 'Active Player', 'en');
    db.prepare('UPDATE reconnect_requests SET created_at = ? WHERE id = ?').run(
      Date.now() - 2 * 24 * 60 * 60 * 1000,
      staleRequest.id,
    );

    store.pruneExpiredRooms();

    expect(store.getRoomById(expiredRoom.id)).toBeUndefined();
    expect(store.listPlayers(expiredRoom.id)).toHaveLength(0);
    expect(store.getReconnectRequest(expiredRoom.id, oldRequest.id)).toBeUndefined();
    expect(store.getRoomById(activeRoom.id)).toBeDefined();
    const pending = store.listReconnectRequests(activeRoom.id).map((entry) => entry.id);
    expect(pending).toContain(freshRequest.id);
    expect(pending).not.toContain(staleRequest.id);
  });
});

describe('spectators and history', () => {
  it('creates spectators and verifies their tokens', () => {
    const { room } = store.createRoom();
    const { spectator, token } = store.createSpectator(room.id, '  Watcher  ', 'en');
    expect(spectator.name).toBe('Watcher');
    expect(spectator.roomId).toBe(room.id);
    expect(store.listSpectators(room.id).map((entry) => entry.id)).toContain(spectator.id);
    expect(store.getSpectatorByToken(room.id, token)?.id).toBe(spectator.id);
    expect(store.getSpectatorByToken(room.id, 'bad-token')).toBeUndefined();
  });

  it('lists snapshots with round metadata and restores by id', () => {
    const { room } = store.createRoom();
    const state = makeGameState('game-history', room.id, room.code, [
      { id: 'p1', name: 'One', seatNo: 1, role: 'villager' },
      { id: 'p2', name: 'Two', seatNo: 2, role: 'werewolf' },
    ]);
    store.saveGameState(state);
    store.saveSnapshot(state, 'start');
    const afterCast = { ...state, round: 2 };
    store.saveGameState(afterCast);
    store.saveSnapshot(afterCast);

    const snapshots = store.listSnapshots(state.id);
    expect(snapshots).toHaveLength(2);
    expect(snapshots[0]?.round).toBe(2);
    const first = snapshots.find((entry) => entry.round === 1)!;
    expect(store.loadSnapshot(state.id, first.id)?.round).toBe(1);
    store.deleteSnapshotsFrom(state.id, snapshots[0]!.seq);
    expect(store.listSnapshots(state.id).map((entry) => entry.id)).toEqual([first.id]);
  });

  it('deletes idle rooms older than the idle TTL and returns their ids', () => {
    const { room } = store.createRoom();
    db.prepare('UPDATE rooms SET created_at = ? WHERE id = ?').run(
      Date.now() - dbModule.ROOM_IDLE_TTL_MS - 1000,
      room.id,
    );
    const removed = store.pruneExpiredRooms();
    expect(removed).toContain(room.id);
    expect(store.getRoomById(room.id)).toBeUndefined();
  });
});

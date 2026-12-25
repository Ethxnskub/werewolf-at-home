import { randomUUID } from 'node:crypto';
import { db } from '../db.js';
import { generateRoomCode, generateSecret, hashSecret, verifySecret } from '../auth.js';
import type { Language } from '../game/types.js';
import {
  ROOM_TTL_MS,
  mapPlayer,
  mapRoom,
  mapSpectator,
  normalizeLanguage,
  withTransaction,
} from './common.js';
import type {
  PlayerRecord,
  PlayerRow,
  RoomRecord,
  RoomRow,
  SpectatorRecord,
  SpectatorRow,
} from './common.js';

export function getRoomById(id: string): RoomRecord | undefined {
  const row = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as unknown as RoomRow | undefined;
  return row ? mapRoom(row) : undefined;
}

export function getRoomByCode(code: string): RoomRecord | undefined {
  const row = db.prepare('SELECT * FROM rooms WHERE code = ?').get(code.trim()) as unknown as RoomRow | undefined;
  return row ? mapRoom(row) : undefined;
}

export function createRoom(settings: { revealOnDeath?: boolean; amuletOn?: boolean } = {}): {
  room: RoomRecord;
} {
  let code = generateRoomCode();
  for (let attempt = 0; attempt < 50 && getRoomByCode(code); attempt += 1) {
    code = generateRoomCode();
  }
  if (getRoomByCode(code)) throw new Error('Unable to allocate a unique room code.');

  const id = randomUUID();
  const now = Date.now();
  const room: RoomRecord = {
    id,
    code,
    status: 'LOBBY',
    revealOnDeath: settings.revealOnDeath ?? true,
    amuletOn: settings.amuletOn ?? false,
    createdAt: now,
    expiresAt: now + ROOM_TTL_MS,
  };
  db.prepare(
    `INSERT INTO rooms (id, code, moderator_key_hash, status, reveal_on_death, amulet_on, created_at, expires_at)
     VALUES (?, ?, '', ?, ?, ?, ?, ?)`,
  ).run(
    room.id,
    room.code,
    room.status,
    room.revealOnDeath ? 1 : 0,
    room.amuletOn ? 1 : 0,
    room.createdAt,
    room.expiresAt,
  );
  return { room };
}

export function updateRoomSettings(
  roomId: string,
  settings: { revealOnDeath?: boolean; amuletOn?: boolean },
): RoomRecord | undefined {
  const current = getRoomById(roomId);
  if (!current) return undefined;
  const revealOnDeath = settings.revealOnDeath ?? current.revealOnDeath;
  const amuletOn = settings.amuletOn ?? current.amuletOn;
  db.prepare('UPDATE rooms SET reveal_on_death = ?, amulet_on = ? WHERE id = ?').run(
    revealOnDeath ? 1 : 0,
    amuletOn ? 1 : 0,
    roomId,
  );
  return getRoomById(roomId);
}

export function updateRoomStatus(roomId: string, status: string): RoomRecord | undefined {
  const result = db.prepare('UPDATE rooms SET status = ? WHERE id = ?').run(status, roomId);
  if (Number(result.changes) === 0) return undefined;
  return getRoomById(roomId);
}

export function listActiveRooms(options: { playingOnly?: boolean } = {}): RoomRecord[] {
  const now = Date.now();
  const rows = options.playingOnly
    ? (db
        .prepare("SELECT * FROM rooms WHERE expires_at > ? AND status != 'LOBBY' ORDER BY created_at ASC")
        .all(now) as unknown as RoomRow[])
    : (db
        .prepare('SELECT * FROM rooms WHERE expires_at > ? ORDER BY created_at ASC')
        .all(now) as unknown as RoomRow[]);
  return rows.map(mapRoom);
}

export function listPlayers(roomId: string): PlayerRecord[] {
  const rows = db
    .prepare('SELECT * FROM players WHERE room_id = ? ORDER BY seat_no ASC, created_at ASC')
    .all(roomId) as unknown as PlayerRow[];
  return rows.map(mapPlayer);
}

export function getPlayerById(id: string): PlayerRecord | undefined {
  const row = db.prepare('SELECT * FROM players WHERE id = ?').get(id) as unknown as PlayerRow | undefined;
  return row ? mapPlayer(row) : undefined;
}

export function findPlayerByName(roomId: string, name: string): PlayerRecord | undefined {
  const target = name.trim().toLowerCase();
  if (!target) return undefined;
  const players = listPlayers(roomId);
  return players.find((player) => player.name.trim().toLowerCase() === target);
}

export function getPlayerByToken(roomId: string, token: string): PlayerRecord | undefined {
  if (!token) return undefined;
  const rows = db
    .prepare('SELECT * FROM players WHERE room_id = ? ORDER BY seat_no ASC')
    .all(roomId) as unknown as PlayerRow[];
  for (const row of rows) {
    if (verifySecret(token, row.token_hash)) return mapPlayer(row);
  }
  return undefined;
}

export function createPlayer(
  roomId: string,
  name: string,
  language: Language = 'en',
): { player: PlayerRecord; token: string } {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Player name is required.');
  if (findPlayerByName(roomId, trimmed)) throw new Error('NAME_TAKEN');

  const players = listPlayers(roomId);
  const seatNo = players.reduce((max, player) => Math.max(max, player.seatNo), 0) + 1;
  const id = randomUUID();
  const token = generateSecret();
  const now = Date.now();
  db.prepare(
    `INSERT INTO players (id, room_id, name, seat_no, token_hash, connected, language, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
  ).run(id, roomId, trimmed, seatNo, hashSecret(token), normalizeLanguage(language), now, now);
  const player = getPlayerById(id);
  if (!player) throw new Error('Failed to create player.');
  return { player, token };
}

export function createSpectator(
  roomId: string,
  name: string,
  language: Language = 'en',
): { spectator: SpectatorRecord; token: string } {
  const trimmed = name.trim() || 'Watcher';
  const id = randomUUID();
  const token = generateSecret();
  const now = Date.now();
  db.prepare(
    `INSERT INTO spectators (id, room_id, name, token_hash, language, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, roomId, trimmed.slice(0, 24), hashSecret(token), normalizeLanguage(language), now, now);
  return {
    spectator: {
      id,
      roomId,
      name: trimmed.slice(0, 24),
      language: normalizeLanguage(language),
      createdAt: now,
      lastSeenAt: now,
    },
    token,
  };
}

export function listSpectators(roomId: string): SpectatorRecord[] {
  const rows = db
    .prepare('SELECT * FROM spectators WHERE room_id = ? ORDER BY created_at ASC, rowid ASC')
    .all(roomId) as unknown as SpectatorRow[];
  return rows.map(mapSpectator);
}

export function getSpectatorByToken(roomId: string, token: string): SpectatorRecord | undefined {
  if (!token) return undefined;
  const rows = db
    .prepare('SELECT * FROM spectators WHERE room_id = ? ORDER BY created_at ASC')
    .all(roomId) as unknown as SpectatorRow[];
  for (const row of rows) {
    if (verifySecret(token, row.token_hash)) {
      db.prepare('UPDATE spectators SET last_seen_at = ? WHERE id = ?').run(Date.now(), row.id);
      return mapSpectator(row);
    }
  }
  return undefined;
}

export function setPlayerConnected(playerId: string, connected: boolean): PlayerRecord | undefined {
  const result = db
    .prepare('UPDATE players SET connected = ?, last_seen_at = ? WHERE id = ?')
    .run(connected ? 1 : 0, Date.now(), playerId);
  if (Number(result.changes) === 0) return undefined;
  return getPlayerById(playerId);
}

export function setPlayerLanguage(playerId: string, language: Language): PlayerRecord | undefined {
  const result = db
    .prepare('UPDATE players SET language = ? WHERE id = ?')
    .run(normalizeLanguage(language), playerId);
  if (Number(result.changes) === 0) return undefined;
  return getPlayerById(playerId);
}

export function reorderPlayers(roomId: string, orderedIds: string[]): boolean {
  const players = listPlayers(roomId);
  if (orderedIds.length !== players.length) return false;
  const existing = new Set(players.map((player) => player.id));
  const seen = new Set<string>();
  for (const id of orderedIds) {
    if (!existing.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  if (seen.size !== existing.size) return false;

  const update = db.prepare('UPDATE players SET seat_no = ? WHERE id = ? AND room_id = ?');
  withTransaction(() => {
    orderedIds.forEach((id, index) => {
      update.run(index + 1, id, roomId);
    });
  });
  return true;
}

export function removePlayer(playerId: string, roomId: string): boolean {
  const result = db
    .prepare('DELETE FROM players WHERE id = ? AND room_id = ?')
    .run(playerId, roomId);
  if (Number(result.changes) === 0) return false;
  db.prepare('DELETE FROM reconnect_requests WHERE room_id = ? AND player_id = ?').run(roomId, playerId);
  const remaining = listPlayers(roomId);
  const update = db.prepare('UPDATE players SET seat_no = ? WHERE id = ? AND room_id = ?');
  withTransaction(() => {
    remaining.forEach((player, index) => {
      update.run(index + 1, player.id, roomId);
    });
  });
  return true;
}

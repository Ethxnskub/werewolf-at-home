import { randomUUID } from 'node:crypto';
import { DEFAULT_TIMERS, type GameTimers } from '../../shared/timers.js';
import { all, batch, get, run } from '../db.js';
import { generateRoomCode, generateSecret, hashSecret, verifySecret } from '../auth.js';
import type { Language } from '../game/types.js';
import {
  ROOM_TTL_MS,
  mapPlayer,
  mapRoom,
  mapSpectator,
  normalizeLanguage,
} from './common.js';
import { clearAvatars } from './avatars.js';
import type {
  PlayerRecord,
  PlayerRow,
  RoomRecord,
  RoomRow,
  SpectatorRecord,
  SpectatorRow,
  Statement,
} from './common.js';

export async function getRoomById(id: string): Promise<RoomRecord | undefined> {
  const row = await get<RoomRow>('SELECT * FROM rooms WHERE id = ?', id);
  return row ? mapRoom(row) : undefined;
}

export async function getRoomByCode(code: string): Promise<RoomRecord | undefined> {
  const row = await get<RoomRow>('SELECT * FROM rooms WHERE code = ?', code.trim());
  return row ? mapRoom(row) : undefined;
}

export async function createRoom(settings: { revealOnDeath?: boolean; amuletOn?: boolean } = {}): Promise<{
  room: RoomRecord;
}> {
  let code = generateRoomCode();
  for (let attempt = 0; attempt < 50 && (await getRoomByCode(code)); attempt += 1) {
    code = generateRoomCode();
  }
  if (await getRoomByCode(code)) throw new Error('Unable to allocate a unique room code.');

  const id = randomUUID();
  const now = Date.now();
  const room: RoomRecord = {
    id,
    code,
    status: 'LOBBY',
    revealOnDeath: settings.revealOnDeath ?? true,
    amuletOn: settings.amuletOn ?? false,
    timers: { ...DEFAULT_TIMERS },
    voiceOn: false,
    voiceApplied: '',
    createdAt: now,
    expiresAt: now + ROOM_TTL_MS,
  };
  await run(
    `INSERT INTO rooms (id, code, moderator_key_hash, status, reveal_on_death, amulet_on, moderator_seen_at, created_at, expires_at)
     VALUES (?, ?, '', ?, ?, ?, ?, ?, ?)`,
    room.id,
    room.code,
    room.status,
    room.revealOnDeath ? 1 : 0,
    room.amuletOn ? 1 : 0,
    now,
    room.createdAt,
    room.expiresAt,
  );
  return { room };
}

export interface RoomSettingsPatch {
  revealOnDeath?: boolean;
  amuletOn?: boolean;
  timers?: Partial<GameTimers>;
}

export async function updateRoomSettings(
  roomId: string,
  settings: RoomSettingsPatch,
): Promise<RoomRecord | undefined> {
  const flag = (value: boolean | undefined) => (value === undefined ? null : Number(value));
  await run(
    `UPDATE rooms SET
       reveal_on_death = COALESCE(?, reveal_on_death),
       amulet_on = COALESCE(?, amulet_on),
       day_seconds = COALESCE(?, day_seconds),
       nomination_seconds = COALESCE(?, nomination_seconds),
       vote_seconds = COALESCE(?, vote_seconds)
     WHERE id = ?`,
    flag(settings.revealOnDeath),
    flag(settings.amuletOn),
    settings.timers?.day ?? null,
    settings.timers?.nomination ?? null,
    settings.timers?.vote ?? null,
    roomId,
  );
  return getRoomById(roomId);
}

export async function updateRoomStatus(roomId: string, status: string): Promise<RoomRecord | undefined> {
  const changes = await run('UPDATE rooms SET status = ? WHERE id = ?', status, roomId);
  if (changes === 0) return undefined;
  return getRoomById(roomId);
}

export async function listActiveRooms(options: { playingOnly?: boolean } = {}): Promise<RoomRecord[]> {
  const now = Date.now();
  const rows = options.playingOnly
    ? await all<RoomRow>(
        "SELECT * FROM rooms WHERE expires_at > ? AND status != 'LOBBY' ORDER BY created_at ASC",
        now,
      )
    : await all<RoomRow>('SELECT * FROM rooms WHERE expires_at > ? ORDER BY created_at ASC', now);
  return rows.map(mapRoom);
}

export async function listPlayers(roomId: string): Promise<PlayerRecord[]> {
  const rows = await all<PlayerRow>(
    'SELECT * FROM players WHERE room_id = ? ORDER BY seat_no ASC, created_at ASC',
    roomId,
  );
  return rows.map(mapPlayer);
}

export async function getPlayerById(id: string): Promise<PlayerRecord | undefined> {
  const row = await get<PlayerRow>('SELECT * FROM players WHERE id = ?', id);
  return row ? mapPlayer(row) : undefined;
}

export async function findPlayerByName(roomId: string, name: string): Promise<PlayerRecord | undefined> {
  const target = name.trim().toLowerCase();
  if (!target) return undefined;
  const players = await listPlayers(roomId);
  return players.find((player) => player.name.trim().toLowerCase() === target);
}

export async function getPlayerByToken(roomId: string, token: string): Promise<PlayerRecord | undefined> {
  if (!token) return undefined;
  const rows = await all<PlayerRow>(
    'SELECT * FROM players WHERE room_id = ? ORDER BY seat_no ASC',
    roomId,
  );
  for (const row of rows) {
    if (verifySecret(token, row.token_hash)) return mapPlayer(row);
  }
  return undefined;
}

export async function createPlayer(
  roomId: string,
  name: string,
  language: Language = 'en',
): Promise<{ player: PlayerRecord; token: string }> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Player name is required.');
  if (await findPlayerByName(roomId, trimmed)) throw new Error('NAME_TAKEN');

  const players = await listPlayers(roomId);
  const seatNo = players.reduce((max, player) => Math.max(max, player.seatNo), 0) + 1;
  const id = randomUUID();
  const token = generateSecret();
  const now = Date.now();
  await run(
    `INSERT INTO players (id, room_id, name, seat_no, token_hash, connected, language, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    id,
    roomId,
    trimmed,
    seatNo,
    hashSecret(token),
    normalizeLanguage(language),
    now,
    now,
  );
  const player = await getPlayerById(id);
  if (!player) throw new Error('Failed to create player.');
  return { player, token };
}

export async function createSpectator(
  roomId: string,
  name: string,
  language: Language = 'en',
): Promise<{ spectator: SpectatorRecord; token: string }> {
  const trimmed = name.trim() || 'Watcher';
  const id = randomUUID();
  const token = generateSecret();
  const tokenHash = hashSecret(token);
  const now = Date.now();
  await run(
    `INSERT INTO spectators (id, room_id, name, token_hash, language, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    roomId,
    trimmed.slice(0, 24),
    tokenHash,
    normalizeLanguage(language),
    now,
    now,
  );
  return {
    spectator: {
      id,
      roomId,
      name: trimmed.slice(0, 24),
      tokenHash,
      language: normalizeLanguage(language),
      roleAccess: 'pending',
      createdAt: now,
      lastSeenAt: now,
    },
    token,
  };
}

export async function listSpectators(roomId: string): Promise<SpectatorRecord[]> {
  const rows = await all<SpectatorRow>(
    'SELECT * FROM spectators WHERE room_id = ? ORDER BY created_at ASC, rowid ASC',
    roomId,
  );
  return rows.map(mapSpectator);
}

export async function setSpectatorAccess(
  roomId: string,
  spectatorId: string,
  access: 'approved' | 'denied',
): Promise<boolean> {
  return (
    (await run('UPDATE spectators SET role_access = ? WHERE id = ? AND room_id = ?', access, spectatorId, roomId)) > 0
  );
}

/** Approval covers one game: someone who joins the next one may still watch on another device. */
export function resetSpectatorAccess(roomId: string): Statement {
  return { sql: "UPDATE spectators SET role_access = 'pending' WHERE room_id = ?", args: [roomId] };
}

/** Turns a watcher into a player who keeps the same id and the same token. */
export function seatSpectator(spectator: SpectatorRecord, name: string, seatNo: number): Statement[] {
  return [
    {
      sql: `INSERT INTO players (id, room_id, name, seat_no, token_hash, connected, language, created_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      args: [
        spectator.id,
        spectator.roomId,
        name,
        seatNo,
        spectator.tokenHash,
        spectator.language,
        Date.now(),
        spectator.lastSeenAt,
      ],
    },
    { sql: 'DELETE FROM spectators WHERE id = ?', args: [spectator.id] },
  ];
}

export async function getSpectatorByToken(roomId: string, token: string): Promise<SpectatorRecord | undefined> {
  if (!token) return undefined;
  const rows = await all<SpectatorRow>(
    'SELECT * FROM spectators WHERE room_id = ? ORDER BY created_at ASC',
    roomId,
  );
  for (const row of rows) {
    if (verifySecret(token, row.token_hash)) {
      await run('UPDATE spectators SET last_seen_at = ? WHERE id = ?', Date.now(), row.id);
      return mapSpectator(row);
    }
  }
  return undefined;
}

export async function setPlayerConnected(
  playerId: string,
  connected: boolean,
): Promise<PlayerRecord | undefined> {
  const changes = await run(
    'UPDATE players SET connected = ?, last_seen_at = ? WHERE id = ?',
    connected ? 1 : 0,
    Date.now(),
    playerId,
  );
  if (changes === 0) return undefined;
  return getPlayerById(playerId);
}

export async function setPlayerLanguage(
  playerId: string,
  language: Language,
): Promise<PlayerRecord | undefined> {
  const changes = await run(
    'UPDATE players SET language = ? WHERE id = ?',
    normalizeLanguage(language),
    playerId,
  );
  if (changes === 0) return undefined;
  return getPlayerById(playerId);
}

export async function reorderPlayers(roomId: string, orderedIds: string[]): Promise<boolean> {
  const players = await listPlayers(roomId);
  if (orderedIds.length !== players.length) return false;
  const existing = new Set(players.map((player) => player.id));
  const seen = new Set<string>();
  for (const id of orderedIds) {
    if (!existing.has(id) || seen.has(id)) return false;
    seen.add(id);
  }
  if (seen.size !== existing.size) return false;

  await batch(
    orderedIds.map((id, index) => ({
      sql: 'UPDATE players SET seat_no = ? WHERE id = ? AND room_id = ?',
      args: [index + 1, id, roomId],
    })),
  );
  return true;
}

export async function removePlayer(playerId: string, roomId: string): Promise<boolean> {
  const deleted = await run('DELETE FROM players WHERE id = ? AND room_id = ?', playerId, roomId);
  if (deleted === 0) return false;
  await batch([clearAvatars(roomId, playerId)]);
  await run('DELETE FROM reconnect_requests WHERE room_id = ? AND player_id = ?', roomId, playerId);
  const remaining = await listPlayers(roomId);
  await batch(
    remaining.map((player, index) => ({
      sql: 'UPDATE players SET seat_no = ? WHERE id = ? AND room_id = ?',
      args: [index + 1, player.id, roomId],
    })),
  );
  return true;
}

export async function setRoomVoice(roomId: string, on: boolean): Promise<void> {
  await run("UPDATE rooms SET voice_on = ?, voice_applied = '' WHERE id = ?", on ? 1 : 0, roomId);
}

/** True for the one request that gets to replace `from`, so changes are applied once. */
export async function claimVoicePolicy(roomId: string, from: string, to: string): Promise<boolean> {
  return (await run('UPDATE rooms SET voice_applied = ? WHERE id = ? AND voice_applied = ?', to, roomId, from)) > 0;
}

export async function setPlayerVoiceMuted(roomId: string, playerId: string, muted: boolean): Promise<boolean> {
  return (
    (await run('UPDATE players SET voice_muted = ? WHERE id = ? AND room_id = ?', muted ? 1 : 0, playerId, roomId)) > 0
  );
}

export async function touchModerator(roomId: string): Promise<void> {
  await run('UPDATE rooms SET moderator_seen_at = ? WHERE id = ?', Date.now(), roomId);
}

export async function getModeratorSeenAt(roomId: string): Promise<number> {
  const row = await get<{ moderator_seen_at: number }>(
    'SELECT moderator_seen_at FROM rooms WHERE id = ?',
    roomId,
  );
  return Number(row?.moderator_seen_at ?? 0);
}

export async function touchPlayerPresence(playerId: string): Promise<void> {
  await run('UPDATE players SET connected = 1, last_seen_at = ? WHERE id = ?', Date.now(), playerId);
}

export async function markStalePlayersOffline(roomId: string, cutoff: number): Promise<void> {
  await run(
    'UPDATE players SET connected = 0 WHERE room_id = ? AND connected = 1 AND last_seen_at < ?',
    roomId,
    cutoff,
  );
}

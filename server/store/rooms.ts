import { randomUUID } from 'node:crypto';
import { DEFAULT_TIMERS, type GameTimers } from '../../shared/timers.js';
import type { RoomSummaryView } from '../../shared/views.js';
import { all, batch, get, ROOM_IDLE_TTL_MS, run } from '../db.js';
import { generateRoomCode, generateSecret, hashSecret, verifySecret } from '../auth.js';
import type { Language } from '../game/types.js';
import { clearAvatars } from './avatars.js';
import {
  ROOM_TTL_MS,
  mapPlayer,
  mapRoom,
  mapSpectator,
  normalizeLanguage,
  type PageState,
  type PlayerRecord,
  type PlayerRow,
  type RoomRecord,
  type RoomRow,
  type SpectatorRecord,
  type SpectatorRow,
  type Statement,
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
    auto: false,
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
  auto?: boolean;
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
       vote_seconds = COALESCE(?, vote_seconds),
       turn_seconds = COALESCE(?, turn_seconds),
       away_seconds = COALESCE(?, away_seconds),
       auto_on = COALESCE(?, auto_on)
     WHERE id = ?`,
    flag(settings.revealOnDeath),
    flag(settings.amuletOn),
    settings.timers?.day ?? null,
    settings.timers?.nomination ?? null,
    settings.timers?.vote ?? null,
    settings.timers?.turn ?? null,
    settings.timers?.away ?? null,
    flag(settings.auto),
    roomId,
  );
  return getRoomById(roomId);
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
  return (await listPlayers(roomId)).find((player) => verifySecret(token, player.tokenHash));
}

/** Why someone could not sit down. */
export class NoSeatError extends Error {
  constructor(readonly reason: 'name_taken' | 'room_full' | 'already_started' | 'already_seated') {
    super(reason);
  }
}

export const MAX_PLAYERS = 20;

interface NewSeat {
  id: string;
  roomId: string;
  name: string;
  tokenHash: string;
  connected: boolean;
  language: Language;
  /** Missing for a guest. */
  account?: Owner | null;
}

/** Whose seat it is, across rooms and names. */
export interface Owner {
  id: string;
  username: string;
}

/** Sits someone down. One statement, so that people who join at the same moment never share a seat or a name. */
async function sitDown({ id, roomId, name, tokenHash, connected, language, account }: NewSeat): Promise<void> {
  const now = Date.now();
  const sameName = name.toLowerCase();
  const seated = await run(
    `INSERT INTO players (id, room_id, name, seat_no, token_hash, connected, language, created_at, last_seen_at, account_id, username)
     SELECT ?, ?, ?, (SELECT COALESCE(MAX(seat_no), 0) + 1 FROM players WHERE room_id = ?), ?, ?, ?, ?, ?, ?, ?
     WHERE (SELECT COUNT(*) FROM players WHERE room_id = ?) < ?
       AND NOT EXISTS (SELECT 1 FROM players WHERE room_id = ? AND (name = ? OR lower(trim(name)) = ? OR account_id = ?))
       AND NOT EXISTS (SELECT 1 FROM rooms WHERE id = ? AND status <> 'LOBBY')`,
    id,
    roomId,
    name,
    roomId,
    tokenHash,
    connected ? 1 : 0,
    normalizeLanguage(language),
    now,
    now,
    account?.id ?? null,
    account?.username ?? null,
    roomId,
    MAX_PLAYERS,
    roomId,
    name,
    sameName,
    account?.id ?? null,
    roomId,
  );
  if (seated > 0) return;
  const players = await listPlayers(roomId);
  if (account && players.some((player) => player.accountId === account.id)) throw new NoSeatError('already_seated');
  if (players.some((player) => player.name.trim().toLowerCase() === sameName)) throw new NoSeatError('name_taken');
  throw new NoSeatError(players.length >= MAX_PLAYERS ? 'room_full' : 'already_started');
}

export async function createPlayer(
  roomId: string,
  name: string,
  language: Language = 'en',
  account?: Owner | null,
): Promise<{ player: PlayerRecord; token: string }> {
  const trimmed = name.trim();
  if (!trimmed) throw new Error('Player name is required.');
  const id = randomUUID();
  const token = generateSecret();
  await sitDown({ id, roomId, name: trimmed, tokenHash: hashSecret(token), connected: false, language, account });
  const player = await getPlayerById(id);
  if (!player) throw new Error('Failed to create player.');
  return { player, token };
}

const ownerOf = ({ accountId: id, username }: Pick<SpectatorRecord, 'accountId' | 'username'>): Owner | null =>
  id && username ? { id, username } : null;

/** Hands a seat or a place to watch to the device its owner is on now. The one before it is let go. */
export async function reissueToken(table: 'players' | 'spectators', id: string): Promise<string> {
  const token = generateSecret();
  await run(`UPDATE ${table} SET token_hash = ?, last_seen_at = ? WHERE id = ?`, hashSecret(token), Date.now(), id);
  // Whoever takes the seat again has come back, even before their screen first asks for news.
  if (table === 'players') await run('UPDATE players SET away_since = 0 WHERE id = ?', id);
  return token;
}

/** Gives a watcher a seat while the room is in the lobby. They keep their id and their token. */
export async function seatInLobby(spectator: SpectatorRecord, name: string): Promise<void> {
  const { id, roomId, tokenHash, language } = spectator;
  await sitDown({ id, roomId, name, tokenHash, connected: true, language, account: ownerOf(spectator) });
  await run('DELETE FROM spectators WHERE id = ?', id);
}

/** Gives a seat another name. False once the game has started, or when someone in the room has that name. */
export async function renamePlayer(roomId: string, playerId: string, name: string): Promise<boolean> {
  const renamed = await run(
    `UPDATE players SET name = ? WHERE id = ? AND room_id = ?
       AND NOT EXISTS (SELECT 1 FROM players WHERE room_id = ? AND id <> ? AND (name = ? OR lower(trim(name)) = ?))
       AND NOT EXISTS (SELECT 1 FROM rooms WHERE id = ? AND status <> 'LOBBY')`,
    name,
    playerId,
    roomId,
    roomId,
    playerId,
    name,
    name.toLowerCase(),
    roomId,
  );
  return renamed > 0;
}

export async function createSpectator(
  roomId: string,
  name: string,
  language: Language = 'en',
  account?: Owner | null,
): Promise<{ spectator: SpectatorRecord; token: string }> {
  const token = generateSecret();
  const now = Date.now();
  const spectator: SpectatorRecord = {
    id: randomUUID(),
    roomId,
    name: (name.trim() || 'Watcher').slice(0, 24),
    tokenHash: hashSecret(token),
    language: normalizeLanguage(language),
    roleAccess: 'pending',
    createdAt: now,
    lastSeenAt: now,
    accountId: account?.id ?? null,
    username: account?.username ?? null,
  };
  await run(
    `INSERT INTO spectators (id, room_id, name, token_hash, language, created_at, last_seen_at, account_id, username)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    spectator.id,
    roomId,
    spectator.name,
    spectator.tokenHash,
    spectator.language,
    now,
    now,
    spectator.accountId,
    spectator.username,
  );
  return { spectator, token };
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
      sql: `INSERT INTO players (id, room_id, name, seat_no, token_hash, connected, language, created_at, last_seen_at, account_id, username)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      args: [
        spectator.id,
        spectator.roomId,
        name,
        seatNo,
        spectator.tokenHash,
        spectator.language,
        Date.now(),
        spectator.lastSeenAt,
        spectator.accountId,
        spectator.username,
      ],
    },
    { sql: 'DELETE FROM spectators WHERE id = ?', args: [spectator.id] },
  ];
}

export async function getSpectatorByToken(roomId: string, token: string): Promise<SpectatorRecord | undefined> {
  const spectator = (await listSpectators(roomId)).find((entry) => verifySecret(token, entry.tokenHash));
  if (spectator) await touchSpectator(spectator.id);
  return spectator;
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

/** Gives these players seats 1, 2, 3 and so on. */
function seatStatements(roomId: string, orderedIds: string[]): Statement[] {
  return orderedIds.map((id, index) => ({
    sql: 'UPDATE players SET seat_no = ? WHERE id = ? AND room_id = ?',
    args: [index + 1, id, roomId],
  }));
}

/** False unless `orderedIds` names everyone in the room exactly once. */
export async function reorderPlayers(roomId: string, orderedIds: string[]): Promise<boolean> {
  const unplaced = new Set((await listPlayers(roomId)).map((player) => player.id));
  if (orderedIds.length !== unplaced.size || !orderedIds.every((id) => unplaced.delete(id))) return false;
  await batch(seatStatements(roomId, orderedIds));
  return true;
}

/** What is left of someone in a room besides their seat. */
function traceStatements(roomId: string, playerId: string): Statement[] {
  return [
    clearAvatars(roomId, playerId),
    { sql: 'DELETE FROM reconnect_requests WHERE room_id = ? AND player_id = ?', args: [roomId, playerId] },
  ];
}

/** Empties a seat for someone else. Nobody else moves. */
export function vacateSeat(roomId: string, playerId: string): Statement[] {
  return [
    { sql: 'DELETE FROM players WHERE id = ? AND room_id = ?', args: [playerId, roomId] },
    ...traceStatements(roomId, playerId),
  ];
}

export async function removePlayer(playerId: string, roomId: string): Promise<boolean> {
  const deleted = await run('DELETE FROM players WHERE id = ? AND room_id = ?', playerId, roomId);
  if (deleted === 0) return false;
  const remaining = await listPlayers(roomId);
  await batch([
    ...traceStatements(roomId, playerId),
    ...seatStatements(roomId, remaining.map((player) => player.id)),
  ]);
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

export async function touchSpectator(spectatorId: string): Promise<void> {
  await run('UPDATE spectators SET last_seen_at = ? WHERE id = ?', Date.now(), spectatorId);
}

/** They are here, so their seat no longer waits for them. */
export async function touchPlayerPresence(playerId: string, page: PageState = 'open'): Promise<void> {
  const now = Date.now();
  await run(
    // A page that closes says two things at once, and the one that it is hidden may arrive last.
    `UPDATE players SET connected = 1, last_seen_at = ?, away_since = 0, page = ?
     WHERE id = ? AND NOT (? = 'hidden' AND page = 'closed' AND last_seen_at > ?)`,
    now,
    page,
    playerId,
    page,
    now - 3000,
  );
}

/** Starts, or with zero stops, the time these seats wait. Not for anyone who has come back meanwhile. */
export async function setAwaySince(playerIds: string[], since: number): Promise<void> {
  await batch(
    playerIds.map((id) => ({ sql: 'UPDATE players SET away_since = ? WHERE id = ? AND connected = 0', args: [since, id] })),
  );
}

/**
 * Empties the seat of someone who did not come back in time, unless they just did. Their
 * phone may still ask for it, so it is kept in mind why it is gone.
 */
export async function loseSeat({ id, roomId, awaySince }: PlayerRecord): Promise<boolean> {
  const stillAway = { sql: 'id = ? AND room_id = ? AND connected = 0 AND away_since = ?', args: [id, roomId, awaySince] };
  const [, deleted] = await batch([
    { sql: `INSERT OR IGNORE INTO lost_seats (token_hash, room_id) SELECT token_hash, room_id FROM players WHERE ${stillAway.sql}`, args: stillAway.args },
    { sql: `DELETE FROM players WHERE ${stillAway.sql}`, args: stillAway.args },
  ]);
  if (Number(deleted?.rowsAffected ?? 0) === 0) return false;
  const remaining = await listPlayers(roomId);
  await batch([...traceStatements(roomId, id), ...seatStatements(roomId, remaining.map((player) => player.id))]);
  return true;
}

/** Whether this was the key to a seat that waited too long. */
export async function wasSeatLost(roomId: string, token: string): Promise<boolean> {
  return (await get('SELECT 1 FROM lost_seats WHERE token_hash = ? AND room_id = ?', hashSecret(token), roomId)) !== undefined;
}

export async function markStalePlayersOffline(roomId: string, cutoff: number): Promise<void> {
  await run(
    'UPDATE players SET connected = 0 WHERE room_id = ? AND connected = 1 AND last_seen_at < ?',
    roomId,
    cutoff,
  );
}

export async function nudgePlayer(playerId: string): Promise<void> {
  await run('UPDATE players SET nudged_at = ? WHERE id = ?', Date.now(), playerId);
}

/** Every room that is still there, the newest first. */
export async function listRooms(): Promise<RoomSummaryView[]> {
  const rows = await all<{ code: string; status: string; created_at: number; auto_on: number; players: number; phase: string | null; round: number | null }>(
    `SELECT code, status, created_at, auto_on,
       (SELECT COUNT(*) FROM players WHERE room_id = rooms.id) AS players,
       (SELECT phase FROM games WHERE room_id = rooms.id ORDER BY updated_at DESC, created_at DESC, rowid DESC LIMIT 1) AS phase,
       (SELECT round FROM games WHERE room_id = rooms.id ORDER BY updated_at DESC, created_at DESC, rowid DESC LIMIT 1) AS round
     FROM rooms WHERE expires_at > ? AND created_at >= ? ORDER BY created_at DESC, rowid DESC`,
    Date.now(),
    Date.now() - ROOM_IDLE_TTL_MS,
  );
  return rows.map((row) => {
    // A room in the lobby has no game, whatever was played before.
    const phase = row.status === 'LOBBY' ? 'LOBBY' : ((row.phase ?? 'LOBBY') as RoomSummaryView['phase']);
    return { code: row.code, phase, round: phase === 'LOBBY' ? 0 : Number(row.round ?? 0), playerCount: Number(row.players), auto: Boolean(row.auto_on), createdAt: Number(row.created_at) };
  });
}

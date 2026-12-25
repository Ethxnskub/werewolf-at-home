import { randomUUID } from 'node:crypto';
import { all, batch, get, run, pruneExpiredRooms as pruneDbExpiredRooms } from '../db.js';
import { generateSecret, hashSecret } from '../auth.js';
import type { Language } from '../game/types.js';
import { STALE_REQUEST_MS, mapReconnect, normalizeLanguage } from './common.js';
import type {
  PlayerRecord,
  ReconnectRequestRecord,
  ReconnectRow,
  ReconnectStatus,
} from './common.js';
import { findPlayerByName, getPlayerById } from './rooms.js';

export async function createReconnectRequest(
  roomId: string,
  name: string,
  language: Language = 'en',
): Promise<ReconnectRequestRecord> {
  const trimmed = name.trim();
  const id = randomUUID();
  const now = Date.now();
  const existing = await findPlayerByName(roomId, trimmed);
  await run(
    `INSERT INTO reconnect_requests (id, room_id, name, language, status, created_at, player_id, issued_token)
     VALUES (?, ?, ?, ?, 'pending', ?, ?, NULL)`,
    id,
    roomId,
    trimmed,
    normalizeLanguage(language),
    now,
    existing?.id ?? null,
  );
  return {
    id,
    roomId,
    name: trimmed,
    language: normalizeLanguage(language),
    status: 'pending',
    createdAt: now,
    issuedToken: null,
  };
}

export async function listReconnectRequests(roomId: string): Promise<ReconnectRequestRecord[]> {
  const rows = await all<ReconnectRow>(
    "SELECT * FROM reconnect_requests WHERE room_id = ? AND status = 'pending' ORDER BY created_at ASC, rowid ASC",
    roomId,
  );
  return rows.map(mapReconnect);
}

export async function approveReconnectRequest(
  requestId: string,
): Promise<{ request: ReconnectRequestRecord; player: PlayerRecord; token: string } | undefined> {
  const row = await get<ReconnectRow>('SELECT * FROM reconnect_requests WHERE id = ?', requestId);
  if (!row || row.status !== 'pending') return undefined;
  const player = await findPlayerByName(row.room_id, row.name);
  if (!player) return undefined;

  const token = generateSecret();
  const tokenHash = hashSecret(token);
  const now = Date.now();
  await batch([
    {
      sql: 'UPDATE players SET token_hash = ?, last_seen_at = ? WHERE id = ?',
      args: [tokenHash, now, player.id],
    },
    {
      sql: "UPDATE reconnect_requests SET status = 'approved', player_id = ?, issued_token = ? WHERE id = ?",
      args: [player.id, token, requestId],
    },
  ]);
  const request = mapReconnect({ ...row, status: 'approved', issued_token: token, player_id: player.id });
  const refreshed = (await getPlayerById(player.id)) ?? player;
  return { request, player: refreshed, token };
}

export async function denyReconnectRequest(requestId: string): Promise<ReconnectRequestRecord | undefined> {
  const row = await get<ReconnectRow>('SELECT * FROM reconnect_requests WHERE id = ?', requestId);
  if (!row || row.status !== 'pending') return undefined;
  await run("UPDATE reconnect_requests SET status = 'denied', issued_token = NULL WHERE id = ?", requestId);
  return mapReconnect({ ...row, status: 'denied', issued_token: null });
}

export async function getReconnectRequest(
  roomId: string,
  requestId: string,
): Promise<{ id: string; status: ReconnectStatus; playerId?: string; token?: string } | undefined> {
  const row = await get<ReconnectRow>(
    'SELECT * FROM reconnect_requests WHERE id = ? AND room_id = ?',
    requestId,
    roomId,
  );
  if (!row) return undefined;
  let playerId = row.player_id ?? undefined;
  if (!playerId) {
    const player = await findPlayerByName(roomId, row.name);
    playerId = player?.id;
  }
  let token: string | undefined;
  if (row.status === 'approved' && row.issued_token) {
    token = row.issued_token;
    await run('UPDATE reconnect_requests SET issued_token = NULL WHERE id = ?', requestId);
  }
  const result: { id: string; status: ReconnectStatus; playerId?: string; token?: string } = {
    id: row.id,
    status: row.status as ReconnectStatus,
  };
  if (playerId) result.playerId = playerId;
  if (token !== undefined) result.token = token;
  return result;
}

export async function rotatePlayerToken(
  roomId: string,
  name: string,
): Promise<{ player: PlayerRecord; token: string } | undefined> {
  const player = await findPlayerByName(roomId, name);
  if (!player) return undefined;
  const token = generateSecret();
  const now = Date.now();
  await run(
    'UPDATE players SET token_hash = ?, last_seen_at = ? WHERE id = ?',
    hashSecret(token),
    now,
    player.id,
  );
  return { player: (await getPlayerById(player.id)) ?? player, token };
}

export async function pruneExpiredRooms(): Promise<string[]> {
  const removed = await pruneDbExpiredRooms();
  const cutoff = Date.now() - STALE_REQUEST_MS;
  await run('DELETE FROM reconnect_requests WHERE created_at < ?', cutoff);
  return removed;
}

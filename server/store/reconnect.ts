import { randomUUID } from 'node:crypto';
import { db, pruneExpiredRooms as pruneDbExpiredRooms } from '../db.js';
import { generateSecret, hashSecret } from '../auth.js';
import type { Language } from '../game/types.js';
import { STALE_REQUEST_MS, mapReconnect, normalizeLanguage, withTransaction } from './common.js';
import type {
  PlayerRecord,
  ReconnectRequestRecord,
  ReconnectRow,
  ReconnectStatus,
} from './common.js';
import { findPlayerByName, getPlayerById } from './rooms.js';

export function createReconnectRequest(
  roomId: string,
  name: string,
  language: Language = 'en',
): ReconnectRequestRecord {
  const trimmed = name.trim();
  const id = randomUUID();
  const now = Date.now();
  const existing = findPlayerByName(roomId, trimmed);
  db.prepare(
    `INSERT INTO reconnect_requests (id, room_id, name, language, status, created_at, player_id, issued_token)
     VALUES (?, ?, ?, ?, 'pending', ?, ?, NULL)`,
  ).run(id, roomId, trimmed, normalizeLanguage(language), now, existing?.id ?? null);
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

export function listReconnectRequests(roomId: string): ReconnectRequestRecord[] {
  const rows = db
    .prepare(
      "SELECT * FROM reconnect_requests WHERE room_id = ? AND status = 'pending' ORDER BY created_at ASC, rowid ASC",
    )
    .all(roomId) as unknown as ReconnectRow[];
  return rows.map(mapReconnect);
}

export function approveReconnectRequest(
  requestId: string,
): { request: ReconnectRequestRecord; player: PlayerRecord; token: string } | undefined {
  const row = db.prepare('SELECT * FROM reconnect_requests WHERE id = ?').get(requestId) as unknown as ReconnectRow | undefined;
  if (!row || row.status !== 'pending') return undefined;
  const player = findPlayerByName(row.room_id, row.name);
  if (!player) return undefined;

  const token = generateSecret();
  const tokenHash = hashSecret(token);
  const now = Date.now();
  withTransaction(() => {
    db.prepare('UPDATE players SET token_hash = ?, last_seen_at = ? WHERE id = ?').run(
      tokenHash,
      now,
      player.id,
    );
    db.prepare(
      "UPDATE reconnect_requests SET status = 'approved', player_id = ?, issued_token = ? WHERE id = ?",
    ).run(player.id, token, requestId);
  });
  const request = mapReconnect({ ...row, status: 'approved', issued_token: token, player_id: player.id });
  const refreshed = getPlayerById(player.id) ?? player;
  return { request, player: refreshed, token };
}

export function denyReconnectRequest(requestId: string): ReconnectRequestRecord | undefined {
  const row = db.prepare('SELECT * FROM reconnect_requests WHERE id = ?').get(requestId) as unknown as ReconnectRow | undefined;
  if (!row || row.status !== 'pending') return undefined;
  db.prepare("UPDATE reconnect_requests SET status = 'denied', issued_token = NULL WHERE id = ?").run(
    requestId,
  );
  return mapReconnect({ ...row, status: 'denied', issued_token: null });
}

export function getReconnectRequest(
  roomId: string,
  requestId: string,
): { id: string; status: ReconnectStatus; playerId?: string; token?: string } | undefined {
  const row = db
    .prepare('SELECT * FROM reconnect_requests WHERE id = ? AND room_id = ?')
    .get(requestId, roomId) as unknown as ReconnectRow | undefined;
  if (!row) return undefined;
  let playerId = row.player_id ?? undefined;
  if (!playerId) {
    const player = findPlayerByName(roomId, row.name);
    playerId = player?.id;
  }
  let token: string | undefined;
  if (row.status === 'approved' && row.issued_token) {
    token = row.issued_token;
    db.prepare('UPDATE reconnect_requests SET issued_token = NULL WHERE id = ?').run(requestId);
  }
  const result: { id: string; status: ReconnectStatus; playerId?: string; token?: string } = {
    id: row.id,
    status: row.status as ReconnectStatus,
  };
  if (playerId) result.playerId = playerId;
  if (token !== undefined) result.token = token;
  return result;
}

export function rotatePlayerToken(
  roomId: string,
  name: string,
): { player: PlayerRecord; token: string } | undefined {
  const player = findPlayerByName(roomId, name);
  if (!player) return undefined;
  const token = generateSecret();
  const now = Date.now();
  db.prepare('UPDATE players SET token_hash = ?, last_seen_at = ? WHERE id = ?').run(
    hashSecret(token),
    now,
    player.id,
  );
  return { player: getPlayerById(player.id) ?? player, token };
}

export function pruneExpiredRooms(): string[] {
  const removed = pruneDbExpiredRooms();
  const cutoff = Date.now() - STALE_REQUEST_MS;
  db.prepare('DELETE FROM reconnect_requests WHERE created_at < ?').run(cutoff);
  return removed;
}

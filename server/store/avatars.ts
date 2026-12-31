import { randomUUID } from 'node:crypto';
import { batch, get } from '../db.js';
import type { Statement } from './common.js';

/** Phones shrink pictures to a few kilobytes before sending them. */
const MAX_LENGTH = 60_000;

/** The base64 part of a small JPEG data URL, or null for anything else. */
export function parseAvatar(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_LENGTH) return null;
  const data = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)?.[1];
  const isJpeg = data && Buffer.from(data.slice(0, 8), 'base64').subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  return isJpeg ? data : null;
}

/** Replaces a player's picture. Null goes back to their initials. */
export async function setAvatar(roomId: string, playerId: string, data: string | null): Promise<string | null> {
  // A new id for every picture, so browsers can keep each one without asking again.
  const id = data && randomUUID();
  await batch([
    clearAvatars(roomId, playerId),
    ...(id
      ? [{ sql: 'INSERT INTO avatars (id, room_id, player_id, data) VALUES (?, ?, ?, ?)', args: [id, roomId, playerId, data] }]
      : []),
    { sql: 'UPDATE players SET avatar_id = ? WHERE id = ? AND room_id = ?', args: [id, playerId, roomId] },
  ]);
  return id;
}

export async function getAvatar(id: string): Promise<Buffer | undefined> {
  const row = await get<{ data: string }>('SELECT data FROM avatars WHERE id = ?', id);
  return row && Buffer.from(row.data, 'base64');
}

/** For one player, or for the whole room. */
export function clearAvatars(roomId: string, playerId?: string): Statement {
  return playerId
    ? { sql: 'DELETE FROM avatars WHERE room_id = ? AND player_id = ?', args: [roomId, playerId] }
    : { sql: 'DELETE FROM avatars WHERE room_id = ?', args: [roomId] };
}

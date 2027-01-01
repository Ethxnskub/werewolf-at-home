import { randomUUID } from 'node:crypto';
import { all, get, run } from '../db.js';
import type { GhostMessageView } from '../../shared/views.js';
import type { GameState } from '../game/types.js';
import type { Statement } from './common.js';

const LISTED_MESSAGES = 60;
const BURST = 5;
const BURST_MS = 5000;

// Kept outside the game state: chatting must not collide with game actions,
// be rolled back by an undo, or show up in the event log.

/** False when this player is sending faster than anyone can read. */
export async function addGhostMessage(
  state: GameState,
  sender: { id: string; name: string },
  text: string,
): Promise<boolean> {
  const now = Date.now();
  const recent = await get<{ sent: number }>(
    'SELECT COUNT(*) AS sent FROM ghost_messages WHERE game_id = ? AND sender_id = ? AND created_at > ?',
    state.id,
    sender.id,
    now - BURST_MS,
  );
  if (Number(recent?.sent ?? 0) >= BURST) return false;
  await run(
    'INSERT INTO ghost_messages (id, room_id, game_id, sender_id, name, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    randomUUID(),
    state.roomId,
    state.id,
    sender.id,
    sender.name,
    text,
    now,
  );
  return true;
}

export interface GhostMessageRow {
  id: string;
  sender_id: string;
  name: string;
  text: string;
  created_at: number;
}

/** The latest messages. `game` is SQL for the game's id, with `arg` as its one parameter. */
export function ghostMessageList(game: string, arg: string): Statement {
  return {
    sql: `SELECT id, sender_id, name, text, created_at FROM ghost_messages
     WHERE game_id = ${game} ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    args: [arg, LISTED_MESSAGES],
  };
}

export function readGhostMessages(rows: GhostMessageRow[]): GhostMessageView[] {
  return [...rows]
    .reverse()
    .map((row) => ({ id: row.id, senderId: row.sender_id, name: row.name, text: row.text, at: Number(row.created_at) }));
}

export async function listGhostMessages(gameId: string): Promise<GhostMessageView[]> {
  const { sql, args } = ghostMessageList('?', gameId);
  return readGhostMessages(await all<GhostMessageRow>(sql, ...args));
}

export function clearGhostMessages(roomId: string): Statement {
  return { sql: 'DELETE FROM ghost_messages WHERE room_id = ?', args: [roomId] };
}

import { randomUUID } from 'node:crypto';
import { all, get, run } from '../db.js';
import type { ChatMessageView } from '../../shared/views.js';
import type { Statement } from './common.js';

const LISTED_MESSAGES = 60;
const BURST = 5;
const BURST_MS = 5000;

// Kept outside the game state: chatting must not collide with game actions,
// be rolled back by an undo, or show up in the event log.

/**
 * Where a message belongs. The table was made for the eliminated players of one
 * game, so its `game_id` holds that game, or the room itself for the lobby.
 */
export interface Chat {
  roomId: string;
  chatId: string;
}

/** False when this person is sending faster than anyone can read. */
export async function addChatMessage(
  { roomId, chatId }: Chat,
  sender: { id: string; name: string },
  text: string,
): Promise<boolean> {
  const now = Date.now();
  const recent = await get<{ sent: number }>(
    'SELECT COUNT(*) AS sent FROM ghost_messages WHERE game_id = ? AND sender_id = ? AND created_at > ?',
    chatId,
    sender.id,
    now - BURST_MS,
  );
  if (Number(recent?.sent ?? 0) >= BURST) return false;
  await run(
    'INSERT INTO ghost_messages (id, room_id, game_id, sender_id, name, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    randomUUID(),
    roomId,
    chatId,
    sender.id,
    sender.name,
    text,
    now,
  );
  return true;
}

export interface ChatRow {
  id: string;
  sender_id: string;
  name: string;
  text: string;
  created_at: number;
}

/** The latest messages. `chat` is SQL for the chat's id and `args` are its parameters, also those of `when`. */
export function chatList(chat: string, args: string[], when = ''): Statement {
  return {
    sql: `SELECT id, sender_id, name, text, created_at FROM ghost_messages
     WHERE game_id = ${chat} ${when && `AND ${when}`} ORDER BY created_at DESC, rowid DESC LIMIT ?`,
    args: [...args, LISTED_MESSAGES],
  };
}

export function readChatRows(rows: ChatRow[]): ChatMessageView[] {
  return [...rows]
    .reverse()
    .map((row) => ({ id: row.id, senderId: row.sender_id, name: row.name, text: row.text, at: Number(row.created_at) }));
}

export async function listChatMessages(chatId: string): Promise<ChatMessageView[]> {
  const { sql, args } = chatList('?', [chatId]);
  return readChatRows(await all<ChatRow>(sql, ...args));
}

/** Someone's earlier messages get their new name, so that everyone knows who wrote them. */
export async function renameSender(chatId: string, senderId: string, name: string): Promise<void> {
  await run('UPDATE ghost_messages SET name = ? WHERE game_id = ? AND sender_id = ?', name, chatId, senderId);
}

/** What the eliminated players of earlier games wrote. The lobby chat stays. */
export function clearGhostMessages(roomId: string): Statement {
  return { sql: 'DELETE FROM ghost_messages WHERE room_id = ? AND game_id <> ?', args: [roomId, roomId] };
}

export function clearChats(roomId: string): Statement {
  return { sql: 'DELETE FROM ghost_messages WHERE room_id = ?', args: [roomId] };
}

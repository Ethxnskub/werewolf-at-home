import { readBatch } from '../db.js';
import type { ChatMessages } from '../chat.js';
import { hashSecret } from '../auth.js';
import type { GameState } from '../game/types.js';
import { mapPlayer, mapReconnect, mapRoom, mapSpectator } from './common.js';
import type {
  GameRow,
  PlayerRecord,
  PlayerRow,
  ReconnectRequestRecord,
  ReconnectRow,
  RoomRecord,
  RoomRow,
  SnapshotRow,
  SnapshotSummary,
  SpectatorRecord,
  SpectatorRow,
  Statement,
} from './common.js';
import { chatList, readChatRows, WOLVES_SUFFIX, type ChatRow } from './chat.js';
import { readGameRow, readSnapshotRows, snapshotList } from './games.js';

/** Everything one request needs to know about a room. */
export interface RoomSnapshot {
  room: RoomRecord;
  moderatorSeenAt: number;
  players: PlayerRecord[];
  state: GameState | undefined;
  spectators: SpectatorRecord[];
  /** Every circle. `chatView` picks what its reader may see. */
  chat: ChatMessages;
  requests: ReconnectRequestRecord[];
  history: SnapshotSummary[];
  /** When the given moderator session ends, or null if there is no such session. */
  sessionExpiresAt: number | null;
}

const ROOM_ID = '(SELECT id FROM rooms WHERE code = ?)';
/** A room in the lobby has no game, whatever was played before. */
const LATEST_GAME = `WHERE room_id = (SELECT id FROM rooms WHERE code = ? AND status <> 'LOBBY') ORDER BY updated_at DESC, created_at DESC, rowid DESC LIMIT 1`;
const GAME_ID = `(SELECT id FROM games ${LATEST_GAME})`;

/**
 * Reads a room in one trip to the database. Every phone asks for its room once a
 * second, and asking table by table made each of them wait for eight trips in a row.
 * Passing a moderator session also reads what only the moderator sees.
 */
export async function loadRoomSnapshot(code: string, moderatorSession?: string): Promise<RoomSnapshot | undefined> {
  const statements: Statement[] = [
    { sql: 'SELECT * FROM rooms WHERE code = ?', args: [code] },
    { sql: `SELECT * FROM players WHERE room_id = ${ROOM_ID} ORDER BY seat_no ASC, created_at ASC`, args: [code] },
    { sql: `SELECT state_json, version FROM games ${LATEST_GAME}`, args: [code] },
    { sql: `SELECT * FROM spectators WHERE room_id = ${ROOM_ID} ORDER BY created_at ASC, rowid ASC`, args: [code] },
    chatList(ROOM_ID, [code]),
    chatList(`(${GAME_ID} || '${WOLVES_SUFFIX}')`, [code]),
    chatList(GAME_ID, [code]),
  ];
  if (moderatorSession !== undefined) {
    statements.push(
      {
        sql: `SELECT * FROM reconnect_requests WHERE room_id = ${ROOM_ID} AND status = 'pending' ORDER BY created_at ASC, rowid ASC`,
        args: [code],
      },
      snapshotList(GAME_ID, code),
      { sql: 'SELECT expires_at FROM moderator_sessions WHERE token_hash = ?', args: [hashSecret(moderatorSession)] },
    );
  }
  const results = await readBatch(statements);
  const rows = <T>(index: number) => (results[index]?.rows ?? []) as unknown as T[];

  const room = rows<RoomRow & { moderator_seen_at: number }>(0)[0];
  if (!room) return undefined;
  const session = rows<{ expires_at: number }>(9)[0];
  return {
    room: mapRoom(room),
    moderatorSeenAt: Number(room.moderator_seen_at ?? 0),
    players: rows<PlayerRow>(1).map(mapPlayer),
    state: readGameRow(rows<GameRow>(2)[0]),
    spectators: rows<SpectatorRow>(3).map(mapSpectator),
    chat: {
      all: readChatRows('all', rows<ChatRow>(4)),
      wolves: readChatRows('wolves', rows<ChatRow>(5)),
      dead: readChatRows('dead', rows<ChatRow>(6)),
    },
    requests: rows<ReconnectRow>(7).map(mapReconnect),
    history: readSnapshotRows(rows<SnapshotRow>(8)),
    sessionExpiresAt: session ? Number(session.expires_at) : null,
  };
}

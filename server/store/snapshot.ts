import { readBatch } from '../db.js';
import type { ChatMessageView } from '../../shared/views.js';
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
import { chatList, readChatRows, type ChatRow } from './chat.js';
import { readGameRow, readSnapshotRows, snapshotList } from './games.js';

/** Everything one request needs to know about a room. */
export interface RoomSnapshot {
  room: RoomRecord;
  moderatorSeenAt: number;
  players: PlayerRecord[];
  state: GameState | undefined;
  spectators: SpectatorRecord[];
  ghostMessages: ChatMessageView[];
  /** Empty while a game is being played, when nobody may read them. */
  lobbyMessages: ChatMessageView[];
  requests: ReconnectRequestRecord[];
  history: SnapshotSummary[];
  /** When the given moderator session ends, or null if there is no such session. */
  sessionExpiresAt: number | null;
}

const ROOM_ID = '(SELECT id FROM rooms WHERE code = ?)';
const LATEST_GAME = `WHERE room_id = ${ROOM_ID} ORDER BY updated_at DESC, created_at DESC, rowid DESC LIMIT 1`;
const GAME_ID = `(SELECT id FROM games ${LATEST_GAME})`;
const NO_GAME_RUNS = `COALESCE((SELECT phase FROM games ${LATEST_GAME}), 'ENDED') = 'ENDED'`;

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
    chatList(GAME_ID, [code]),
    chatList(ROOM_ID, [code, code], NO_GAME_RUNS),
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
  const session = rows<{ expires_at: number }>(8)[0];
  return {
    room: mapRoom(room),
    moderatorSeenAt: Number(room.moderator_seen_at ?? 0),
    players: rows<PlayerRow>(1).map(mapPlayer),
    state: readGameRow(rows<GameRow>(2)[0]),
    spectators: rows<SpectatorRow>(3).map(mapSpectator),
    ghostMessages: readChatRows(rows<ChatRow>(4)),
    lobbyMessages: readChatRows(rows<ChatRow>(5)),
    requests: rows<ReconnectRow>(6).map(mapReconnect),
    history: readSnapshotRows(rows<SnapshotRow>(7)),
    sessionExpiresAt: session ? Number(session.expires_at) : null,
  };
}

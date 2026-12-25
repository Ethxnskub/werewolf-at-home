import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as {
  DatabaseSync: typeof DatabaseSyncType;
};
const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
fs.mkdirSync(dataDir, { recursive: true });
const dbFile = path.join(dataDir, 'moonlit-village.sqlite');
export const db = new DatabaseSync(dbFile);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  moderator_key_hash TEXT NOT NULL,
  status TEXT NOT NULL,
  reveal_on_death INTEGER NOT NULL DEFAULT 1,
  amulet_on INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  seat_no INTEGER NOT NULL,
  token_hash TEXT NOT NULL,
  connected INTEGER NOT NULL DEFAULT 0,
  language TEXT NOT NULL DEFAULT 'en',
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  UNIQUE(room_id, name)
);

CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  phase TEXT NOT NULL,
  round INTEGER NOT NULL,
  winner TEXT,
  state_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS assignments (
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  team TEXT NOT NULL,
  alive INTEGER NOT NULL,
  flags_json TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (game_id, player_id)
);

CREATE TABLE IF NOT EXISTS actions (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  round INTEGER NOT NULL,
  actor_id TEXT NOT NULL,
  type TEXT NOT NULL,
  target_id TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS nominations (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  round INTEGER NOT NULL,
  nominee_id TEXT NOT NULL,
  nominator_id TEXT NOT NULL,
  seconder_id TEXT,
  status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS votes (
  nomination_id TEXT NOT NULL REFERENCES nominations(id) ON DELETE CASCADE,
  voter_id TEXT NOT NULL,
  choice TEXT NOT NULL,
  weight INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (nomination_id, voter_id)
);

CREATE TABLE IF NOT EXISTS log_entries (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  time INTEGER NOT NULL,
  type TEXT NOT NULL,
  detail_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS game_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  state_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reconnect_requests (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  player_id TEXT,
  issued_token TEXT
);

CREATE TABLE IF NOT EXISTS spectators (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rooms_expires ON rooms(expires_at);
CREATE INDEX IF NOT EXISTS idx_spectators_room ON spectators(room_id);
CREATE INDEX IF NOT EXISTS idx_players_room ON players(room_id);
CREATE INDEX IF NOT EXISTS idx_games_room ON games(room_id);
CREATE INDEX IF NOT EXISTS idx_log_game ON log_entries(game_id);
`);

function ensureColumn(table: string, column: string, definition: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name?: unknown }>;
  if (!columns.some((entry) => String(entry.name) === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  }
}

ensureColumn('reconnect_requests', 'player_id', 'player_id TEXT');
ensureColumn('reconnect_requests', 'issued_token', 'issued_token TEXT');
ensureColumn('game_snapshots', 'round', 'round INTEGER NOT NULL DEFAULT 0');
ensureColumn('game_snapshots', 'phase', "phase TEXT NOT NULL DEFAULT ''");
ensureColumn('game_snapshots', 'label', "label TEXT NOT NULL DEFAULT ''");

db.exec('CREATE INDEX IF NOT EXISTS idx_reconnect_room ON reconnect_requests(room_id, status)');
db.exec('CREATE INDEX IF NOT EXISTS idx_snapshots_game ON game_snapshots(game_id, seq)');

export const ROOM_IDLE_TTL_MS = 12 * 60 * 60 * 1000;

export function pruneExpiredRooms(maxAgeMs = ROOM_IDLE_TTL_MS): string[] {
  const now = Date.now();
  const cutoff = now - maxAgeMs;
  const rows = db
    .prepare('SELECT id FROM rooms WHERE expires_at <= ? OR created_at < ?')
    .all(now, cutoff) as Array<{ id: string }>;
  if (rows.length === 0) return [];
  const remove = db.prepare('DELETE FROM rooms WHERE id = ?');
  for (const row of rows) remove.run(row.id);
  return rows.map((row) => row.id);
}


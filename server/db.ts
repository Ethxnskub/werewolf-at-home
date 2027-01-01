import fs from 'node:fs';
import path from 'node:path';
import type { Client, InStatement, InValue, ResultSet } from '@libsql/client';

const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');

export class StorageNotConfiguredError extends Error {
  constructor() {
    const related = Object.keys(process.env).filter((name) => /TURSO|LIBSQL/i.test(name));
    super(
      'No shared database is configured. Vercel instances do not share a disk, so rooms and ' +
        'moderator sessions would vanish between requests. Set TURSO_DATABASE_URL and ' +
        'TURSO_AUTH_TOKEN in the Vercel project settings, then redeploy. ' +
        `Related variables found: ${related.join(', ') || 'none'}.`,
    );
    this.name = 'StorageNotConfiguredError';
  }
}

function isVercelDeployment(): boolean {
  return Boolean(process.env.VERCEL) && process.env.VERCEL_ENV !== 'development';
}

/**
 * Vercel's Turso integration can add a custom prefix to its variable names
 * (`STORAGE_TURSO_DATABASE_URL`). The plain names win; otherwise a prefix is
 * accepted when only one is present, and the token must share it.
 */
export function remoteDatabase(env: NodeJS.ProcessEnv): { url: string; authToken?: string } | null {
  const urlName = 'TURSO_DATABASE_URL';
  const names = Object.keys(env).filter((name) => name.endsWith(`_${urlName}`) && env[name]);
  const name = env[urlName] ? urlName : names.length === 1 ? names[0]! : null;
  if (!name) return null;
  const prefix = name.slice(0, -urlName.length);
  return { url: env[name]!, authToken: env[`${prefix}TURSO_AUTH_TOKEN`] };
}

async function connect(): Promise<Client> {
  const remote = remoteDatabase(process.env);
  if (!remote && isVercelDeployment()) throw new StorageNotConfiguredError();
  if (remote) {
    const { createClient } = await import('@libsql/client/web');
    return createClient(remote);
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const specifier = '@libsql/client';
  const { createClient } = (await import(specifier)) as typeof import('@libsql/client');
  const client = createClient({ url: `file:${path.join(dataDir, 'moonlit-village.sqlite')}` });
  await client.execute('PRAGMA journal_mode = WAL').catch(() => undefined);
  await client.execute('PRAGMA busy_timeout = 5000').catch(() => undefined);
  await client.execute('PRAGMA foreign_keys = ON').catch(() => undefined);
  return client;
}

let clientPromise: Promise<Client> | null = null;
let schemaPromise: Promise<void> | null = null;

function client(): Promise<Client> {
  if (!clientPromise) {
    clientPromise = connect().catch((error: unknown) => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}

const SCHEMA: InStatement[] = [
  { sql: `CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    moderator_key_hash TEXT NOT NULL,
    status TEXT NOT NULL,
    reveal_on_death INTEGER NOT NULL DEFAULT 1,
    amulet_on INTEGER NOT NULL DEFAULT 0,
    moderator_seen_at INTEGER NOT NULL DEFAULT 0,
    voice_on INTEGER NOT NULL DEFAULT 0,
    voice_applied TEXT NOT NULL DEFAULT '',
    day_seconds INTEGER NOT NULL DEFAULT 600,
    nomination_seconds INTEGER NOT NULL DEFAULT 45,
    vote_seconds INTEGER NOT NULL DEFAULT 60,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    seat_no INTEGER NOT NULL,
    token_hash TEXT NOT NULL,
    connected INTEGER NOT NULL DEFAULT 0,
    voice_muted INTEGER NOT NULL DEFAULT 0,
    avatar_id TEXT,
    language TEXT NOT NULL DEFAULT 'en',
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL,
    UNIQUE(room_id, name)
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    phase TEXT NOT NULL,
    round INTEGER NOT NULL,
    winner TEXT,
    state_json TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 0
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS assignments (
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    role_key TEXT NOT NULL,
    team TEXT NOT NULL,
    alive INTEGER NOT NULL,
    flags_json TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (game_id, player_id)
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS actions (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    round INTEGER NOT NULL,
    actor_id TEXT NOT NULL,
    type TEXT NOT NULL,
    target_id TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS nominations (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    round INTEGER NOT NULL,
    nominee_id TEXT NOT NULL,
    nominator_id TEXT NOT NULL,
    seconder_id TEXT,
    status TEXT NOT NULL
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS votes (
    nomination_id TEXT NOT NULL REFERENCES nominations(id) ON DELETE CASCADE,
    voter_id TEXT NOT NULL,
    choice TEXT NOT NULL,
    weight INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (nomination_id, voter_id)
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS log_entries (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    time INTEGER NOT NULL,
    type TEXT NOT NULL,
    detail_json TEXT NOT NULL
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS game_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,
    round INTEGER NOT NULL DEFAULT 0,
    phase TEXT NOT NULL DEFAULT '',
    label TEXT NOT NULL DEFAULT '',
    state_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS reconnect_requests (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    player_id TEXT,
    issued_token TEXT
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS spectators (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    role_access TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL,
    last_seen_at INTEGER NOT NULL
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS ghost_messages (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    game_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    name TEXT NOT NULL,
    text TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS avatars (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    data TEXT NOT NULL
  )`, args: [] },
  // Outlives its room on purpose: this is the history across game nights.
  { sql: `CREATE TABLE IF NOT EXISTS game_results (
    id TEXT PRIMARY KEY,
    ended_at INTEGER NOT NULL,
    data_json TEXT NOT NULL
  )`, args: [] },
  { sql: `CREATE TABLE IF NOT EXISTS moderator_sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
  )`, args: [] },
  { sql: 'CREATE INDEX IF NOT EXISTS idx_rooms_expires ON rooms(expires_at)', args: [] },
  { sql: 'CREATE INDEX IF NOT EXISTS idx_spectators_room ON spectators(room_id)', args: [] },
  { sql: 'CREATE INDEX IF NOT EXISTS idx_avatars_room ON avatars(room_id, player_id)', args: [] },
  { sql: 'CREATE INDEX IF NOT EXISTS idx_ghost_game ON ghost_messages(game_id, created_at)', args: [] },
  { sql: 'CREATE INDEX IF NOT EXISTS idx_players_room ON players(room_id)', args: [] },
  { sql: 'CREATE INDEX IF NOT EXISTS idx_games_room ON games(room_id)', args: [] },
  { sql: 'CREATE INDEX IF NOT EXISTS idx_log_game ON log_entries(game_id)', args: [] },
  { sql: 'CREATE INDEX IF NOT EXISTS idx_reconnect_room ON reconnect_requests(room_id, status)', args: [] },
  { sql: 'CREATE INDEX IF NOT EXISTS idx_snapshots_game ON game_snapshots(game_id, seq)', args: [] },
];

const COLUMNS: Array<{ table: string; column: string; definition: string }> = [
  { table: 'rooms', column: 'day_seconds', definition: 'day_seconds INTEGER NOT NULL DEFAULT 600' },
  { table: 'rooms', column: 'nomination_seconds', definition: 'nomination_seconds INTEGER NOT NULL DEFAULT 45' },
  { table: 'rooms', column: 'vote_seconds', definition: 'vote_seconds INTEGER NOT NULL DEFAULT 60' },
  { table: 'rooms', column: 'voice_on', definition: 'voice_on INTEGER NOT NULL DEFAULT 0' },
  { table: 'rooms', column: 'voice_applied', definition: "voice_applied TEXT NOT NULL DEFAULT ''" },
  { table: 'players', column: 'avatar_id', definition: 'avatar_id TEXT' },
  { table: 'players', column: 'voice_muted', definition: 'voice_muted INTEGER NOT NULL DEFAULT 0' },
  { table: 'spectators', column: 'role_access', definition: "role_access TEXT NOT NULL DEFAULT 'pending'" },
  { table: 'games', column: 'version', definition: 'version INTEGER NOT NULL DEFAULT 0' },
  { table: 'reconnect_requests', column: 'player_id', definition: 'player_id TEXT' },
  { table: 'reconnect_requests', column: 'issued_token', definition: 'issued_token TEXT' },
  { table: 'game_snapshots', column: 'round', definition: 'round INTEGER NOT NULL DEFAULT 0' },
  { table: 'game_snapshots', column: 'phase', definition: "phase TEXT NOT NULL DEFAULT ''" },
  { table: 'game_snapshots', column: 'label', definition: "label TEXT NOT NULL DEFAULT ''" },
  { table: 'rooms', column: 'moderator_seen_at', definition: 'moderator_seen_at INTEGER NOT NULL DEFAULT 0' },
];

async function initSchema(db: Client): Promise<void> {
  await db.batch(SCHEMA, 'write');
  const has = new Set<string>();
  // Together rather than one by one: someone is waiting for this server to wake up.
  await Promise.all(
    [...new Set(COLUMNS.map((column) => column.table))].map(async (table) => {
      const info = await db.execute(`PRAGMA table_info(${table})`);
      for (const row of info.rows) has.add(`${table}.${String(row.name)}`);
    }),
  );
  for (const { table, column, definition } of COLUMNS) {
    if (has.has(`${table}.${column}`)) continue;
    await db.execute(`ALTER TABLE ${table} ADD COLUMN ${definition}`).catch((error: unknown) => {
      // Another server that started at the same moment was faster.
      if (!/duplicate column/i.test(String(error))) throw error;
    });
  }
}

async function ready(): Promise<Client> {
  const db = await client();
  if (!schemaPromise) {
    schemaPromise = initSchema(db).catch((error: unknown) => {
      schemaPromise = null;
      throw error;
    });
  }
  await schemaPromise;
  return db;
}

export async function all<T>(sql: string, ...args: InValue[]): Promise<T[]> {
  const db = await ready();
  const result = await db.execute({ sql, args });
  return result.rows as unknown as T[];
}

export async function get<T>(sql: string, ...args: InValue[]): Promise<T | undefined> {
  const rows = await all<T>(sql, ...args);
  return rows[0];
}

export async function run(sql: string, ...args: InValue[]): Promise<number> {
  const db = await ready();
  const result = await db.execute({ sql, args });
  return Number(result.rowsAffected ?? 0);
}

export async function batch(statements: InStatement[]): Promise<ResultSet[]> {
  const db = await ready();
  return db.batch(statements, 'write');
}

/** Several reads in one trip, all seeing the same moment. */
export async function readBatch(statements: InStatement[]): Promise<ResultSet[]> {
  const db = await ready();
  return db.batch(statements, 'read');
}

export const db = {
  execute: async (sql: string, ...args: InValue[]) => {
    const clientDb = await ready();
    return clientDb.execute({ sql, args });
  },
  close: async () => {
    const resolved = clientPromise ? await clientPromise : null;
    resolved?.close();
    clientPromise = null;
    schemaPromise = null;
  },
};

export const ROOM_IDLE_TTL_MS = 12 * 60 * 60 * 1000;

export async function pruneExpiredRooms(maxAgeMs = ROOM_IDLE_TTL_MS): Promise<string[]> {
  const now = Date.now();
  const cutoff = now - maxAgeMs;
  const rows = await all<{ id: string }>(
    'SELECT id FROM rooms WHERE expires_at <= ? OR created_at < ?',
    now,
    cutoff,
  );
  if (rows.length === 0) return [];
  await batch(
    rows.flatMap((row) => [
      { sql: 'DELETE FROM ghost_messages WHERE room_id = ?', args: [row.id] },
      { sql: 'DELETE FROM avatars WHERE room_id = ?', args: [row.id] },
      { sql: 'DELETE FROM rooms WHERE id = ?', args: [row.id] },
    ]),
  );
  return rows.map((row) => row.id);
}

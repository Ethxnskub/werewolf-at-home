import fs from 'node:fs';
import path from 'node:path';
import type { Client, InStatement, InValue, ResultSet } from '@libsql/client';
import { ADDED_COLUMNS, TABLES } from './schema.js';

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

async function initSchema(db: Client): Promise<void> {
  await db.batch(TABLES, 'write');
  const has = new Set<string>();
  // Together rather than one by one: someone is waiting for this server to wake up.
  await Promise.all(
    [...new Set(ADDED_COLUMNS.map(([table]) => table))].map(async (table) => {
      const info = await db.execute(`PRAGMA table_info(${table})`);
      for (const row of info.rows) has.add(`${table}.${String(row.name)}`);
    }),
  );
  for (const [table, column, definition] of ADDED_COLUMNS) {
    if (has.has(`${table}.${column}`)) continue;
    await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`).catch((error: unknown) => {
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

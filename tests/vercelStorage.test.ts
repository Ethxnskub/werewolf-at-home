import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { MODERATOR_PASSWORD } from './moderatorPassword';

const dataDir = path.join(os.tmpdir(), `moonlit-village-vercel-${randomUUID()}`);

async function call(url: string, init?: RequestInit): Promise<{ status: number; body: unknown }> {
  const { default: app } = await import('../api/index.js');
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${url}`, init);
    return { status: res.status, body: await res.json() };
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubEnv('DATA_DIR', dataDir);
  vi.stubEnv('VERCEL', '1');
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('TURSO_DATABASE_URL', '');
});

afterEach(async () => {
  const { db } = await import('../server/db.js');
  await db.close();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('storage on Vercel', () => {
  it('refuses to run on the instance disk when no shared database is set', async () => {
    const login = await call('/api/moderator/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: MODERATOR_PASSWORD }),
    });
    expect(login).toEqual({ status: 503, body: { error: 'storage_not_configured' } });
    expect(await call('/api/health')).toEqual({ status: 503, body: { error: 'storage_not_configured' } });
    expect(fs.existsSync(dataDir)).toBe(false);
  });

  it('reads the variables with or without an integration prefix', async () => {
    const { remoteDatabase } = await import('../server/db.js');
    const plain = { TURSO_DATABASE_URL: 'libsql://plain', TURSO_AUTH_TOKEN: 'a' };
    const prefixed = { STORAGE_TURSO_DATABASE_URL: 'libsql://prefixed', STORAGE_TURSO_AUTH_TOKEN: 'b' };
    expect(remoteDatabase({})).toBeNull();
    expect(remoteDatabase(plain)).toEqual({ url: 'libsql://plain', authToken: 'a' });
    expect(remoteDatabase({ ...prefixed, TURSO_AUTH_TOKEN: 'a' })).toEqual({ url: 'libsql://prefixed', authToken: 'b' });
    expect(remoteDatabase({ ...prefixed, ...plain })).toEqual({ url: 'libsql://plain', authToken: 'a' });
    expect(remoteDatabase({ ...prefixed, OTHER_TURSO_DATABASE_URL: 'libsql://other' })).toBeNull();
  });

  it('still allows a local database under `vercel dev`', async () => {
    vi.stubEnv('VERCEL_ENV', 'development');
    expect(await call('/api/health')).toEqual({ status: 200, body: { ok: true } });
  });
});

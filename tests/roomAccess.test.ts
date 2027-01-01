import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MODERATOR_PASSWORD } from './moderatorPassword';

const tempDir = path.join(os.tmpdir(), `moonlit-village-access-${randomUUID()}`);

let httpServer: typeof import('../server/index.js').httpServer;
let dbModule: typeof import('../server/db.js');
let baseUrl = '';

beforeAll(async () => {
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.DATA_DIR = tempDir;
  ({ httpServer } = await import('../server/index.js'));
  dbModule = await import('../server/db.js');
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Server did not bind a port.');
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  try {
    await dbModule.db.close();
  } catch {
    // ignore close errors
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
});

async function createRoom(token: string): Promise<Response> {
  return fetch(`${baseUrl}/api/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-moderator-session': token },
    body: JSON.stringify({}),
  });
}

describe('room access and moderator authorization', () => {
  it('rejects room creation without a moderator session', async () => {
    const anonymous = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(anonymous.status).toBe(403);

    const forged = await createRoom('not-a-real-session');
    expect(forged.status).toBe(403);
  });

  it('issues a session on the right password and verifies it', async () => {
    const wrong = await fetch(`${baseUrl}/api/moderator/auth`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: 'wrong' }),
    });
    expect(wrong.status).toBe(401);

    const auth = await fetch(`${baseUrl}/api/moderator/auth`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: MODERATOR_PASSWORD }),
    });
    expect(auth.status).toBe(200);
    const { token } = (await auth.json()) as { token: string };
    expect(token.length).toBeGreaterThan(16);

    const session = await fetch(`${baseUrl}/api/moderator/session`, {
      headers: { 'x-moderator-session': token },
    });
    expect(session.status).toBe(200);

    const created = await createRoom(token);
    expect(created.status).toBe(201);

    const logout = await fetch(`${baseUrl}/api/moderator/logout`, {
      method: 'POST',
      headers: { 'x-moderator-session': token },
    });
    expect(logout.status).toBe(200);

    const afterLogout = await fetch(`${baseUrl}/api/moderator/session`, {
      headers: { 'x-moderator-session': token },
    });
    expect(afterLogout.status).toBe(403);
  });

  it('stays shut, and says why, on a server without a moderator password', async () => {
    const signIn = (password: string) =>
      fetch(`${baseUrl}/api/moderator/auth`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
    process.env.MODERATOR_PASSWORD = '';
    try {
      for (const password of ['', MODERATOR_PASSWORD]) {
        const answer = await signIn(password);
        expect(answer.status).toBe(503);
        expect(await answer.json()).toEqual({ error: 'moderator_password_unset' });
      }
    } finally {
      process.env.MODERATOR_PASSWORD = MODERATOR_PASSWORD;
    }
    expect((await signIn(MODERATOR_PASSWORD)).status).toBe(200);
  });

  it('looks up existing rooms and reports unknown codes as 404', async () => {
    const auth = await fetch(`${baseUrl}/api/moderator/auth`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: MODERATOR_PASSWORD }),
    });
    const { token } = (await auth.json()) as { token: string };
    const created = await createRoom(token);
    const room = (await created.json()) as { code: string };

    const found = await fetch(`${baseUrl}/api/rooms/${room.code}`);
    expect(found.status).toBe(200);
    const status = (await found.json()) as { code: string; joinable: boolean; started: boolean };
    expect(status).toMatchObject({ code: room.code, joinable: true, started: false });

    let missing = '';
    for (let candidate = 0; candidate < 50; candidate += 1) {
      const code = String(candidate).padStart(6, '0');
      if (code === room.code) continue;
      const response = await fetch(`${baseUrl}/api/rooms/${code}`);
      if (response.status === 404) {
        missing = code;
        break;
      }
    }
    expect(missing).not.toBe('');

    const malformed = await fetch(`${baseUrl}/api/rooms/nope`);
    expect(malformed.status).toBe(404);
  });
});

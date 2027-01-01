import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MODERATOR_PASSWORD } from './moderatorPassword';

const tempDir = path.join(os.tmpdir(), `moonlit-village-http-${randomUUID()}`);

let server: Server;
let baseUrl = '';

async function api(
  method: string,
  url: string,
  options: { headers?: Record<string, string>; body?: unknown } = {},
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${url}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, data };
}

beforeAll(async () => {
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.DATA_DIR = tempDir;
  const { createApp } = await import('../server/app.js');
  const { createPollCapture } = await import('../server/httpTransport.js');
  const app = createApp(createPollCapture().io);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  const dbModule = await import('../server/db.js');
  try {
    await dbModule.db.close();
  } catch {
    // ignore close errors
  }
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('HTTP polling transport', () => {
  it('runs the lobby flow over state and action endpoints', async () => {
    const denied = await api('POST', '/api/rooms', { body: {} });
    expect(denied.status).toBe(403);

    const auth = await api('POST', '/api/moderator/auth', { body: { password: MODERATOR_PASSWORD } });
    expect(auth.status).toBe(200);
    const moderatorSession = String(auth.data?.token ?? '');
    expect(moderatorSession.length).toBeGreaterThan(0);
    const moderatorHeaders = { 'x-moderator-session': moderatorSession };

    const created = await api('POST', '/api/rooms', { headers: moderatorHeaders, body: {} });
    expect(created.status).toBe(201);
    const code = String(created.data?.code ?? '');
    expect(code).toMatch(/^\d{6}$/);

    const players: Array<{ playerId: string; token: string }> = [];
    for (let i = 1; i <= 5; i += 1) {
      const joined = await api('POST', `/api/rooms/${code}/join`, {
        body: { name: `P${i}`, language: 'en' },
      });
      expect(joined.status).toBe(201);
      players.push({
        playerId: String(joined.data?.playerId ?? ''),
        token: String(joined.data?.token ?? ''),
      });
    }

    const modState = await api('GET', `/api/rooms/${code}/state`, { headers: moderatorHeaders });
    expect(modState.status).toBe(200);
    expect(modState.data?.role).toBe('moderator');
    expect((modState.data?.view as { phase?: string } | undefined)?.phase).toBe('LOBBY');

    const p1Headers = { 'x-player-token': players[0]!.token };
    const before = await api('GET', `/api/rooms/${code}/state`, { headers: p1Headers });
    expect(before.status).toBe(200);
    expect(before.data?.role).toBe('player');
    expect((before.data?.view as { phase?: string } | undefined)?.phase).toBe('LOBBY');

    const started = await api('POST', `/api/rooms/${code}/action`, {
      headers: moderatorHeaders,
      body: {
        event: 'game.start',
        payload: {
          roleCounts: { werewolf: 1, seer: 1, villager: 3 },
          settings: { revealOnDeath: true, amuletOn: false },
        },
      },
    });
    expect(started.status).toBe(200);
    expect((started.data?.ack as { ok?: boolean } | undefined)?.ok).toBe(true);
    expect((started.data?.view as { phase?: string } | undefined)?.phase).toBe('DEALING');

    const dealing = await api('GET', `/api/rooms/${code}/state`, { headers: p1Headers });
    expect(dealing.status).toBe(200);
    expect((dealing.data?.view as { phase?: string } | undefined)?.phase).toBe('DEALING');

    const kicked = await api('POST', `/api/rooms/${code}/action`, {
      headers: moderatorHeaders,
      body: { event: 'player.kick', payload: { playerId: players[4]!.playerId } },
    });
    expect(kicked.status).toBe(200);
    expect((kicked.data?.ack as { ok?: boolean } | undefined)?.ok).toBe(true);

    const removed = await api('GET', `/api/rooms/${code}/state`, {
      headers: { 'x-player-token': players[4]!.token },
    });
    expect(removed.status).toBe(403);
    expect(removed.data?.error).toBe('player_removed');

    const stillHere = await api('GET', `/api/rooms/${code}/state`, { headers: p1Headers });
    expect(stillHere.status).toBe(200);

    const left = await api('POST', `/api/rooms/${code}/action`, {
      headers: moderatorHeaders,
      body: { event: 'room.leave', payload: {} },
    });
    expect(left.status).toBe(200);
    expect(left.data?.closed).toBe(true);
    const events = (left.data?.events ?? []) as Array<{ event: string }>;
    expect(events.some((entry) => entry.event === 'room.closed')).toBe(true);

    const gone = await api('GET', `/api/rooms/${code}/state`, { headers: p1Headers });
    expect(gone.status).toBe(404);

    const missingCode = code === '999999' ? '999998' : '999999';
    const missing = await api('GET', `/api/rooms/${missingCode}/state`, { headers: moderatorHeaders });
    expect(missing.status).toBe(404);
  });

  async function openRoom(): Promise<{ code: string; host: Record<string, string>; player: Record<string, string> }> {
    const auth = await api('POST', '/api/moderator/auth', { body: { password: MODERATOR_PASSWORD } });
    const host = { 'x-moderator-session': String(auth.data?.token) };
    const created = await api('POST', '/api/rooms', { headers: host, body: {} });
    const code = String(created.data?.code);
    const joined = await api('POST', `/api/rooms/${code}/join`, { body: { name: 'P1' } });
    return { code, host, player: { 'x-player-token': String(joined.data?.token) } };
  }

  it('keeps the room open and flags the moderator as away when they stop checking in', async () => {
    const { run } = await import('../server/db.js');
    const { code, host, player } = await openRoom();
    const state = (headers: Record<string, string>) => api('GET', `/api/rooms/${code}/state`, { headers });

    expect((await state(player)).data?.moderatorAway).toBe(false);

    await run('UPDATE rooms SET moderator_seen_at = ? WHERE code = ?', Date.now() - 60 * 60 * 1000, code);
    const away = await state(player);
    expect(away.status).toBe(200);
    expect(away.data?.moderatorAway).toBe(true);
    const action = await api('POST', `/api/rooms/${code}/action`, {
      headers: player,
      body: { event: 'client.sync' },
    });
    expect(action.data?.closed).toBe(false);
    expect(action.data?.moderatorAway).toBe(true);

    expect((await state(host)).status).toBe(200);
    expect((await state(player)).data?.moderatorAway).toBe(false);
  });

  it('closes a room once it expires and clears it when the next room is created', async () => {
    const { get, run } = await import('../server/db.js');
    const { code, host, player } = await openRoom();
    await run('UPDATE rooms SET expires_at = ? WHERE code = ?', Date.now() - 1, code);

    expect((await api('GET', `/api/rooms/${code}/state`, { headers: player })).status).toBe(404);
    expect((await api('GET', `/api/rooms/${code}/state`, { headers: host })).status).toBe(404);

    expect((await api('POST', '/api/rooms', { headers: host, body: {} })).status).toBe(201);
    expect(await get('SELECT id FROM rooms WHERE code = ?', code)).toBeUndefined();
  });
});

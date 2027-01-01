import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { ModeratorView, PlayerView } from '../shared/views';
import { MODERATOR_PASSWORD } from './moderatorPassword';

const tempDir = path.join(os.tmpdir(), `moonlit-village-avatars-${randomUUID()}`);
type Headers = Record<string, string>;
let server: Server;
let baseUrl = '';
let host: Headers = {};

async function call<T>(method: string, url: string, headers: Headers = {}, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as T };
}

beforeAll(async () => {
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.DATA_DIR = tempDir;
  const { createApp } = await import('../server/app.js');
  const { createPollCapture } = await import('../server/httpTransport.js');
  server = createServer(createApp(createPollCapture().io));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const auth = await call<{ token: string }>('POST', '/api/moderator/auth', {}, { password: MODERATOR_PASSWORD });
  host = { 'x-moderator-session': auth.body.token };
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await (await import('../server/db.js')).db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

const jpeg = (bytes: number[]) => `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...bytes]).toString('base64')}`;

async function room() {
  const { code } = (await call<{ code: string }>('POST', '/api/rooms', host, {})).body;
  const join = async (name: string) =>
    (await call<{ playerId: string; token: string }>('POST', `/api/rooms/${code}/join`, {}, { name })).body;
  const [ada, ben] = [await join('Ada'), await join('Ben')];
  const as = (token: string) => ({ 'x-player-token': token });
  const save = (token: string, picture: unknown) =>
    call<{ avatar: string | null; error?: string }>('PUT', `/api/rooms/${code}/avatar`, as(token), { picture });
  const seen = async (headers: Headers) =>
    (await call<{ view: PlayerView | ModeratorView }>('GET', `/api/rooms/${code}/state`, headers)).body.view.players.map(
      (player) => player.avatar ?? null
    );
  const load = (id: string) => fetch(`${baseUrl}/api/avatars/${id}`);
  return { code, ada, ben, as, save, seen, load };
}

describe('player pictures', () => {
  it('reach everyone in the room, and players without one keep their initials', async () => {
    const { ada, ben, as, save, seen, load } = await room();
    expect(await seen(as(ben.token))).toEqual([null, null]);
    const { avatar } = (await save(ada.token, jpeg([1, 2, 3]))).body;
    expect(await seen(as(ben.token))).toEqual([avatar, null]);
    expect(await seen(host)).toEqual([avatar, null]);
    const picture = await load(avatar!);
    expect(picture.headers.get('content-type')).toBe('image/jpeg');
    expect(picture.headers.get('x-content-type-options')).toBe('nosniff');
    expect([...new Uint8Array(await picture.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  });

  it('can be replaced and removed, which deletes the old file', async () => {
    const { ada, as, save, seen, load } = await room();
    const first = (await save(ada.token, jpeg([1]))).body.avatar!;
    const second = (await save(ada.token, jpeg([2]))).body.avatar!;
    expect(second).not.toBe(first);
    expect((await load(first)).status).toBe(404);
    expect((await save(ada.token, null)).body.avatar).toBeNull();
    expect((await load(second)).status).toBe(404);
    expect(await seen(as(ada.token))).toEqual([null, null]);
  });

  it('must be small JPEGs from a seated player', async () => {
    const { code, ada, save } = await room();
    const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')}`;
    const fake = `data:image/jpeg;base64,${Buffer.from('<svg onload=alert(1)>').toString('base64')}`;
    for (const picture of [png, fake, 'https://example.com/a.jpg', 7, undefined, jpeg(Array(50_000).fill(1))]) {
      expect((await save(ada.token, picture)).status).toBe(400);
    }
    expect((await save('wrong', jpeg([1]))).status).toBe(403);
    expect((await call('PUT', `/api/rooms/${code}/avatar`, host, { picture: jpeg([1]) })).status).toBe(403);
  });

  it('stay through a game, and leave with a kicked player and with the room', async () => {
    const { code, ada, ben, save, load, seen } = await room();
    for (const name of ['Cora', 'Dex', 'Eli', 'Fay']) await call('POST', `/api/rooms/${code}/join`, {}, { name });
    const act = (event: string, payload: unknown = {}) => call('POST', `/api/rooms/${code}/action`, host, { event, payload });
    const [a, b] = [(await save(ada.token, jpeg([1]))).body.avatar!, (await save(ben.token, jpeg([2]))).body.avatar!];
    await act('game.start', { roleCounts: { werewolf: 1, villager: 5 } });
    expect((await seen(host)).slice(0, 2)).toEqual([a, b]);
    await act('player.kick', { playerId: ben.playerId });
    expect((await load(b)).status).toBe(404);
    expect((await load(a)).status).toBe(200);
    await act('room.leave');
    expect((await load(a)).status).toBe(404);
  });
});

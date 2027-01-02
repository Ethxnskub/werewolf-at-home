import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { expected } from '../src/components/AwayNotice';
import type { ModeratorView, PlayerView } from '../shared/views';
import { MODERATOR_PASSWORD } from './moderatorPassword';

// A phone that is not heard from any more, without anyone having pressed Leave. Only the
// clock is made up here: it jumps, and the phones that are still there ask for news.

const tempDir = path.join(os.tmpdir(), `moonlit-village-lost-${randomUUID()}`);
const MINUTE = 60_000;
/** Nobody counts as gone before 15 seconds without a word. */
const STEP_MS = 10_000;
type Headers = Record<string, string>;
let server: Server;
let baseUrl = '';
let host: Headers = {};

async function call<T>(method: string, url: string, headers: Headers = {}, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(`${baseUrl}${url}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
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
});
afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await (await import('../server/db.js')).db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  host = { 'x-moderator-session': (await call<{ token: string }>('POST', '/api/moderator/auth', {}, { password: MODERATOR_PASSWORD })).body.token };
});
afterEach(() => void vi.useRealTimers());

const NAMES = ['Ada', 'Ben', 'Cora', 'Dex', 'Eli', 'Fay'];

async function table(settings: object = {}) {
  const { code } = (await call<{ code: string }>('POST', '/api/rooms', host, {})).body;
  const phones: Array<{ id: string; headers: Headers }> = [];
  for (const name of NAMES) {
    const { body } = await call<{ playerId: string; token: string }>('POST', `/api/rooms/${code}/join`, {}, { name });
    phones.push({ id: body.playerId, headers: { 'x-player-token': body.token } });
  }
  const ask = (index: number, page?: string) => call<{ view: PlayerView; error?: string; lost?: boolean }>('GET', `/api/rooms/${code}/state`, { ...phones[index]!.headers, ...(page && { 'x-page': page }) });
  const act = async (event: string, payload: unknown = {}) => (await call<{ ack: { ok: boolean }; view: ModeratorView }>('POST', `/api/rooms/${code}/action`, host, { event, payload })).body;
  if (Object.keys(settings).length > 0) await act('settings.update', settings);
  for (const index of phones.keys()) await ask(index);
  /** Time goes by, and these phones keep asking while it does. */
  const wait = async (ms: number, here: number[]) => {
    for (let passed = 0; passed < ms; passed += STEP_MS) {
      vi.setSystemTime(Date.now() + STEP_MS);
      await Promise.all(here.map((index) => ask(index)));
    }
  };
  const names = async (index: number) => (await ask(index)).body.view.players.map(({ name }) => name);
  /** Deals, with the wolf on the last seat, and goes on to the first day. */
  const play = async (roles = ['villager', 'villager', 'villager', 'villager', 'villager', 'werewolf']) => {
    await act('game.start', { roleCounts: { werewolf: 1, villager: 5 } });
    for (const [index, roleKey] of roles.entries()) await act('moderator.override', { action: 'setRole', playerId: phones[index]!.id, roleKey });
    await act('game.beginNight');
    await act('night.next');
    await act('night.confirm');
  };
  return { code, phones, ask, act, wait, names, play };
}

const all = [0, 1, 2, 3, 4, 5];
const without = (...gone: number[]) => all.filter((index) => !gone.includes(index));

describe('a lost connection in the lobby', () => {
  it('keeps the seat for three minutes, tells how long, and then gives it up', async () => {
    const { code, ask, wait, names } = await table();
    await wait(20_000, without(1));
    const ben = (await ask(0)).body.view.players[1]!;
    expect(ben).toMatchObject({ name: 'Ben', connected: false });
    expect(ben.awayUntil! - Date.now()).toBeGreaterThan(2.7 * MINUTE);
    await wait(2 * MINUTE, without(1));
    expect(await names(0)).toEqual(NAMES);
    await wait(MINUTE + 10_000, without(1));
    expect(await names(0)).toEqual(['Ada', 'Cora', 'Dex', 'Eli', 'Fay']);

    // Their phone learns why, and there is a seat for them again.
    expect(await ask(1)).toMatchObject({ status: 403, body: { error: 'player_removed', lost: true } });
    expect((await call('POST', `/api/rooms/${code}/join`, {}, { name: 'Ben' })).status).toBe(201);
  });

  it('forgets about it once they are back', async () => {
    const { ask, wait, names } = await table();
    await wait(2.5 * MINUTE, without(1));
    expect((await ask(1)).status).toBe(200);
    expect((await ask(0)).body.view.players[1]).toMatchObject({ connected: true, awayUntil: null });
    await wait(2.5 * MINUTE, without(1));
    expect(await names(0)).toEqual(NAMES);
  });

  it('uses the time the room has chosen', async () => {
    const { wait, names } = await table({ timers: { away: 60 } });
    await wait(1.5 * MINUTE, without(1, 2));
    expect(await names(0)).toEqual(['Ada', 'Dex', 'Eli', 'Fay']);
  });

  it('does not take a kicked player for a lost one', async () => {
    const { ask, act, phones } = await table();
    await act('player.kick', { playerId: phones[1]!.id });
    expect(await ask(1)).toMatchObject({ status: 403, body: { lost: false } });
  });
});

describe('a phone that says why it goes quiet', () => {
  it('has longer when it is only locked', async () => {
    const { ask, act, wait, names, play } = await table();
    await play();
    await ask(1, 'hidden');
    await wait(5 * MINUTE, without(1));
    expect(await names(0)).toEqual(NAMES);
    expect((await act('client.sync')).view.players[1]).toMatchObject({ connected: false, asleep: true });
    await wait(11 * MINUTE, without(1));
    expect(await names(0)).not.toContain('Ben');
  });

  it('has not when the page is closed, in whatever order it says so', async () => {
    const { ask, wait, names } = await table();
    await ask(1, 'hidden');
    await ask(1, 'closed');
    await ask(2, 'closed');
    await ask(2, 'hidden');
    await wait(3.5 * MINUTE, without(1, 2));
    expect(await names(0)).toEqual(['Ada', 'Dex', 'Eli', 'Fay']);
  });

  it('is simply back after loading the page again', async () => {
    const { ask, wait, names } = await table();
    await ask(1, 'closed');
    await wait(4 * MINUTE, all);
    expect(await names(0)).toEqual(NAMES);
  });
});

describe('a lost connection during a game', () => {
  it('puts whoever is alive out of it, with nobody at the console', async () => {
    const { ask, act, wait, names, play } = await table();
    await play();
    await wait(4 * MINUTE, without(2));
    expect(await names(0)).toEqual(['Ada', 'Ben', 'Dex', 'Eli', 'Fay']);
    expect((await ask(0)).body.view.phase).toBe('DAY');
    expect((await act('client.sync')).view.log.at(-1)).toMatchObject({ type: 'player.lost', detail: { name: 'Cora' } });
  });

  it('ends the game when the last wolf is gone', async () => {
    const { ask, wait, play } = await table();
    await play();
    await wait(4 * MINUTE, without(5));
    expect((await ask(0)).body.view).toMatchObject({ phase: 'ENDED', game: { winner: 'village' } });
  });

  it('leaves the dead alone, and everyone while the day is stopped or the game is over', async () => {
    const { act, wait, names, play, phones } = await table();
    await play();
    await act('moderator.override', { action: 'kill', playerId: phones[1]!.id });
    await wait(4 * MINUTE, without(1));
    expect(await names(0)).toEqual(NAMES);

    await act('day.pause', { paused: true });
    await wait(20 * MINUTE, without(1, 2));
    expect(await names(0)).toEqual(NAMES);
    // It counts from here, and not from when they left.
    await act('day.pause', { paused: false });
    await wait(2 * MINUTE, without(1, 2));
    expect(await names(0)).toEqual(NAMES);
    await wait(1.5 * MINUTE, without(1, 2));
    expect(await names(0)).toEqual(['Ada', 'Ben', 'Dex', 'Eli', 'Fay']);

    await act('moderator.override', { action: 'endGame', winner: 'village' });
    await wait(20 * MINUTE, [0]);
    expect(await names(0)).toHaveLength(5);
  });

  it('gives someone who is away when the next game starts the full time again', async () => {
    const { act, wait, names, play } = await table();
    await play();
    await act('moderator.override', { action: 'endGame', winner: 'village' });
    await wait(10 * MINUTE, without(1));
    expect((await act('game.playAgain')).ack.ok).toBe(true);
    await wait(2 * MINUTE, without(1));
    expect(await names(0)).toEqual(NAMES);
    await wait(1.5 * MINUTE, without(1));
    expect(await names(0)).not.toContain('Ben');
  });

  it('throws nobody out when the whole table had put its phones away', async () => {
    const { ask, wait, names, play } = await table();
    await play();
    await wait(30_000, [0]);
    // Ada was the last to look, and is the first one back.
    vi.setSystemTime(Date.now() + 30 * MINUTE);
    expect(await names(0)).toEqual(NAMES);
    await wait(MINUTE, [0]);
    for (const index of without(3)) expect((await ask(index)).status).toBe(200);
    await wait(2.5 * MINUTE, without(3));
    expect(await names(0)).toEqual(['Ada', 'Ben', 'Cora', 'Eli', 'Fay']);
  });

  it('blames the network, and not the players, when most of the table goes quiet at once', async () => {
    const { ask, act, wait, play } = await table();
    await play();
    const seats = async () => (await act('client.sync')).view.players.map(({ name }) => name);
    /** The moderator is on mobile data, and sees it all. */
    const watchFor = async (ms: number, here: number[]) => {
      for (let passed = 0; passed < ms; passed += STEP_MS) {
        await wait(STEP_MS, here);
        await act('client.sync');
      }
    };
    await watchFor(8 * MINUTE, []);
    expect(await seats()).toEqual(NAMES);
    // The Wi-Fi is back, and everyone with it but one.
    for (const index of without(4)) expect((await ask(index)).status).toBe(200);
    // So now it is about them, and they have the full time from here.
    await watchFor(2.5 * MINUTE, without(4));
    expect(await seats()).toEqual(NAMES);
    await watchFor(MINUTE, without(4));
    expect(await seats()).toEqual(['Ada', 'Ben', 'Cora', 'Dex', 'Fay']);
  });

  it('empties each seat once, however many phones notice it at the same time', async () => {
    const { ask, wait, names, act, play } = await table();
    await play();
    // They count as gone after 20 seconds, so 10 of their 180 are left, and then it is a little later for everyone.
    await wait(190_000, without(2));
    vi.setSystemTime(Date.now() + 12_000);
    await Promise.all(without(2).flatMap((index) => [ask(index), ask(index)]));
    await wait(STEP_MS, without(2));
    expect(await names(0)).toEqual(['Ada', 'Ben', 'Dex', 'Eli', 'Fay']);
    expect((await act('client.sync')).view.log.filter(({ type }) => type === 'player.lost')).toHaveLength(1);
  });
});

describe('the notice about it', () => {
  it('names whoever runs out of time first, and a locked phone only near the end', () => {
    const now = 1_000_000;
    const player = (name: string, left: number | null) => ({ id: name, name, awayUntil: left === null ? null : now + left });
    const shown = expected([player('Ada', null), player('Ben', 170_000), player('Cora', 20_000), player('Dex', 800_000), player('Eli', -5)], 180_000, now);
    expect(shown.map(({ player: { name }, left }) => [name, left])).toEqual([['Eli', 0], ['Cora', 20_000], ['Ben', 170_000]]);
  });
});

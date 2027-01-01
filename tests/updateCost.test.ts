import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import { MODERATOR_PASSWORD } from './moderatorPassword';

// Every phone asks for an update each second, so what one update costs decides
// how fast the whole game feels. This counts the trips to the database.
const trips = vi.hoisted(() => ({ count: 0, writes: 0 }));

vi.mock('../server/db.js', async (original) => {
  const db = await original<typeof import('../server/db')>();
  const counted =
    <A extends unknown[], R>(run: (...args: A) => Promise<R>, writes: boolean) =>
    (...args: A) => {
      trips.count += 1;
      if (writes) trips.writes += 1;
      return run(...args);
    };
  return {
    ...db,
    all: counted(db.all, false),
    get: counted(db.get, false),
    readBatch: counted(db.readBatch, false),
    run: counted(db.run, true),
    batch: counted(db.batch, true),
  };
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- answers are read field by field
type Json = Record<string, any>;
let server: Server;
let base = '';
let code = '';
let moderator: Record<string, string> = {};
const players: Array<Record<string, string>> = [];

async function call(method: string, path: string, headers: Record<string, string> = {}, body?: unknown): Promise<Json> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...headers, ...(body !== undefined && { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return (await res.json()) as Json;
}

const update = (who: Record<string, string>, version?: string) =>
  call('GET', `/api/rooms/${code}/state`, { ...who, ...(version && { 'x-view-version': version }) });
const act = (who: Record<string, string>, event: string, payload: unknown = {}) =>
  call('POST', `/api/rooms/${code}/action`, who, { event, payload });

async function costOf(task: () => Promise<unknown>): Promise<{ count: number; writes: number }> {
  const before = { ...trips };
  await task();
  return { count: trips.count - before.count, writes: trips.writes - before.writes };
}

beforeAll(async () => {
  const { createApp } = await import('../server/app');
  const { createPollCapture } = await import('../server/httpTransport');
  server = createServer(createApp(createPollCapture().io));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const { token } = await call('POST', '/api/moderator/auth', {}, { password: MODERATOR_PASSWORD });
  moderator = { 'x-moderator-session': token as string };
  ({ code } = (await call('POST', '/api/rooms', moderator, {})) as { code: string });
  for (const name of ['Ada', 'Ben', 'Cora', 'Dex', 'Eli']) {
    const joined = await call('POST', `/api/rooms/${code}/join`, {}, { name });
    players.push({ 'x-player-token': joined.token as string });
  }
  await act(moderator, 'game.start', { roleCounts: { werewolf: 1, seer: 1, villager: 3 }, settings: { revealOnDeath: true, amuletOn: false } });
  for (const player of players) await act(player, 'player.ready');
  await act(moderator, 'game.beginNight');
  for (let step = 0; step < 4; step += 1) await act(moderator, 'night.next');
  await act(moderator, 'night.confirm');
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('an update', () => {
  it('takes one trip to the database, and writes nothing for someone who was just here', async () => {
    const first = await update(players[0]!);
    expect(first.view.phase).toBe('DAY');
    expect(await costOf(() => update(players[0]!))).toEqual({ count: 1, writes: 0 });
    expect(await costOf(() => update(moderator))).toEqual({ count: 1, writes: 0 });
  });

  it('leaves out a view that the phone already has, even while the timer runs', async () => {
    const first = await update(players[0]!);
    await new Promise((resolve) => setTimeout(resolve, 30));
    const again = await update(players[0]!, first.version as string);
    expect(again.unchanged).toBe(true);
    expect(again.view).toBeUndefined();
    expect((await update(moderator, (await update(moderator)).version as string)).unchanged).toBe(true);
  });

  it('brings the new view as soon as something happens', async () => {
    const before = (await update(players[0]!)).version as string;
    const paused = await act(moderator, 'day.pause', { paused: true });
    expect(paused.ack.ok).toBe(true);
    const after = await update(players[0]!, before);
    expect(after.unchanged).toBeUndefined();
    expect(after.view.day.paused).toBe(true);
    expect(after.view.day.remainingMs).toBeGreaterThan(0);
    await act(moderator, 'day.pause', { paused: false });
  });

  it('never repeats a version between two people', async () => {
    const [one, two] = [await update(players[0]!), await update(players[1]!)];
    expect(one.version).not.toBe(two.version);
  });
});

describe('an action', () => {
  it('stays within six trips', async () => {
    const view = (await update(players[0]!)).view as Json;
    const nomineeId = (view.players as Json[]).find((player) => player.id !== view.you.id)!.id as string;
    const cost = await costOf(async () => {
      expect((await act(players[0]!, 'nomination.make', { nomineeId })).ack.ok).toBe(true);
    });
    expect(cost.count).toBeLessThanOrEqual(6);
  });

  it('keeps the whole event log without writing it again', async () => {
    const { all } = await import('../server/db');
    const [game] = await all<{ id: string; state_json: string }>('SELECT id, state_json FROM games');
    const rows = await all<{ id: string }>('SELECT id FROM log_entries WHERE game_id = ?', game!.id);
    const log = (JSON.parse(game!.state_json) as { log: Array<{ id: string }> }).log;
    expect(rows.map((row) => row.id).sort()).toEqual(log.map((entry) => entry.id).sort());
  });
});

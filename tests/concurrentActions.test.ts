import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { ModeratorView } from '../shared/views';
import { MODERATOR_PASSWORD } from './moderatorPassword';

const tempDir = path.join(os.tmpdir(), `moonlit-village-concurrent-${randomUUID()}`);

interface ActionResult {
  ack: { ok: boolean; error?: string; phase?: string };
  view: ModeratorView;
}

type Headers = Record<string, string>;

let server: Server;
let baseUrl = '';
let host: Headers = {};

async function post<T>(url: string, body: unknown, headers: Headers = {}): Promise<T> {
  const res = await fetch(`${baseUrl}${url}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return (await res.json()) as T;
}

async function openRoom(count: number) {
  const { code } = await post<{ code: string }>('/api/rooms', {}, host);
  const players: Array<{ id: string; headers: Headers }> = [];
  for (let i = 1; i <= count; i += 1) {
    const joined = await post<{ playerId: string; token: string }>(`/api/rooms/${code}/join`, { name: `P${i}` });
    players.push({ id: joined.playerId, headers: { 'x-player-token': joined.token } });
  }
  const act = (headers: Headers, event: string, payload: unknown = {}) =>
    post<ActionResult>(`/api/rooms/${code}/action`, { event, payload }, headers);
  const hostView = async (): Promise<ModeratorView> => {
    const res = await fetch(`${baseUrl}/api/rooms/${code}/state`, { headers: host });
    return ((await res.json()) as { view: ModeratorView }).view;
  };
  const deal = () => act(host, 'game.start', { roleCounts: { werewolf: 1, villager: count - 1 } });
  return { players, act, hostView, deal };
}

beforeAll(async () => {
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.DATA_DIR = tempDir;
  const { createApp } = await import('../server/app.js');
  const { createPollCapture } = await import('../server/httpTransport.js');
  server = createServer(createApp(createPollCapture().io));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const { token } = await post<{ token: string }>('/api/moderator/auth', { password: MODERATOR_PASSWORD });
  host = { 'x-moderator-session': token };
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await (await import('../server/db.js')).db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('actions sent at the same moment', () => {
  it('starts the night when every player reveals their card together', async () => {
    const { players, act, hostView, deal } = await openRoom(8);
    expect((await deal()).ack.ok).toBe(true);

    const results = await Promise.all(players.map((player) => act(player.headers, 'player.ready')));
    expect(results.every((result) => result.ack.ok)).toBe(true);
    const view = await hostView();
    expect(view.phase).toBe('NIGHT');
    expect(view.history).toHaveLength(8);

    const repeat = await act(players[0]!.headers, 'player.ready');
    expect(repeat.ack.ok).toBe(true);
    expect((await hostView()).history).toHaveLength(8);
  });

  it('counts every vote cast together', async () => {
    const { players, act, hostView, deal } = await openRoom(6);
    await deal();
    await act(host, 'game.beginNight');
    while ((await hostView()).phase === 'NIGHT') await act(host, 'night.next');
    expect((await act(host, 'night.confirm')).ack.phase).toBe('DAY');
    expect((await act(players[0]!.headers, 'nomination.make', { nomineeId: players[1]!.id })).ack.ok).toBe(true);
    expect((await act(players[2]!.headers, 'nomination.second')).ack.ok).toBe(true);

    const votes = await Promise.all(players.map((player) => act(player.headers, 'vote.cast', { choice: 'live' })));
    expect(votes.every((vote) => vote.ack.ok)).toBe(true);
    const day = (await hostView()).day;
    expect(day?.lastVoteResult?.totalVotes).toBe(6);
  });

  it('deals only one game when the host presses the button twice', async () => {
    const { deal, hostView } = await openRoom(5);
    const results = await Promise.all([deal(), deal()]);
    expect(results.filter((result) => result.ack.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ack.ok)?.ack.error).toBe('This game has already started.');
    expect((await hostView()).phase).toBe('DEALING');
  });
});

describe('leaving the dealing phase', () => {
  it('lets the moderator start the night without everyone', async () => {
    const { players, act, hostView, deal } = await openRoom(5);
    await deal();
    await act(players[0]!.headers, 'player.ready');
    expect((await act(players[0]!.headers, 'game.beginNight')).ack.ok).toBe(false);
    expect((await act(host, 'game.beginNight')).ack).toMatchObject({ ok: true, phase: 'NIGHT' });
    const seen = async () => (await hostView()).players.filter((player) => player.ready).map((player) => player.name);
    expect(await seen()).toEqual(['P1']);
    expect((await act(players[1]!.headers, 'player.ready')).ack.ok).toBe(true);
    expect(await seen()).toEqual(['P1', 'P2']);
    const view = await hostView();
    expect(view.phase).toBe('NIGHT');
    expect(view.history).toHaveLength(2);
  });

  it('starts the night when the only player still missing is kicked', async () => {
    const { players, act, hostView } = await openRoom(6);
    await act(host, 'game.start', { roleCounts: { werewolf: 1, seer: 1, villager: 4 } });
    const missing = (await hostView()).players.find((player) => player.role === 'villager')!;
    for (const player of players) {
      if (player.id !== missing.id) await act(player.headers, 'player.ready');
    }
    expect((await hostView()).phase).toBe('DEALING');
    await act(host, 'player.kick', { playerId: missing.id });
    expect((await hostView()).phase).toBe('NIGHT');
  });

  it('does not skip a role when the host taps Next twice', async () => {
    const { act, hostView } = await openRoom(5);
    await act(host, 'game.start', { roleCounts: { werewolf: 1, seer: 1, villager: 3 } });
    await act(host, 'game.beginNight');
    const first = (await hostView()).night!;
    const tap = () => act(host, 'night.next', { stepId: first.currentStepId });
    const results = await Promise.all([tap(), tap()]);
    expect(results.every((result) => result.ack.ok)).toBe(true);
    expect((await hostView()).night?.currentStepId).toBe(first.steps[1]!.id);
  });
});

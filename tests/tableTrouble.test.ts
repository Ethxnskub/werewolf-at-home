import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ModeratorView, PlayerView } from '../shared/views';
import { MODERATOR_PASSWORD } from './moderatorPassword';

/** Things that happen at a real table: people leave, come back, join late and change phones. */

const tempDir = path.join(os.tmpdir(), `moonlit-village-trouble-${randomUUID()}`);
type Headers = Record<string, string>;
let server: Server;
let baseUrl = '';
let host: Headers = {};

async function call<T = Record<string, never>>(method: string, url: string, body?: unknown, headers: Headers = {}): Promise<T & { status: number }> {
  const res = await fetch(`${baseUrl}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { ...((await res.json()) as T), status: res.status };
}

interface Seat {
  id: string;
  name: string;
  headers: Headers;
}

async function table(count: number) {
  const { code } = await call<{ code: string }>('POST', '/api/rooms', {}, host);
  const join = async (name: string): Promise<Seat & { status: number; error?: string }> => {
    const joined = await call<{ playerId: string; token: string; error?: string }>('POST', `/api/rooms/${code}/join`, { name });
    return { id: joined.playerId, name, headers: { 'x-player-token': joined.token }, status: joined.status, error: joined.error };
  };
  const seats: Seat[] = [];
  for (let n = 1; n <= count; n += 1) seats.push(await join(`P${n}`));
  const act = async (headers: Headers, event: string, payload: unknown = {}) =>
    (await call<{ ack: { ok: boolean; error?: string } }>('POST', `/api/rooms/${code}/action`, { event, payload }, headers)).ack;
  const look = async () => (await call<{ view: ModeratorView }>('GET', `/api/rooms/${code}/state`, undefined, host)).view;
  const see = (headers: Headers) => call<{ view: PlayerView; error?: string }>('GET', `/api/rooms/${code}/state`, undefined, headers);
  const deal = () => act(host, 'game.start', { roleCounts: { werewolf: 1, villager: count - 1 } });
  return { code, seats, join, act, look, see, deal };
}

beforeAll(async () => {
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.DATA_DIR = tempDir;
  const { createApp } = await import('../server/app.js');
  const { createPollCapture } = await import('../server/httpTransport.js');
  server = createServer(createApp(createPollCapture().io));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  host = { 'x-moderator-session': (await call<{ token: string }>('POST', '/api/moderator/auth', { password: MODERATOR_PASSWORD })).token };
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await (await import('../server/db.js')).db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('undo', () => {
  it('does not bring back a player who was removed', async () => {
    const { seats, act, look, deal } = await table(7);
    await deal();
    await act(host, 'game.beginNight');
    await act(host, 'night.next', {});
    const villager = (await look()).players.find(({ role }) => role === 'villager')!;
    expect((await act(host, 'player.kick', { playerId: villager.id })).ok).toBe(true);
    expect((await act(host, 'moderator.override', { action: 'undo' })).ok).toBe(true);
    const view = await look();
    expect(view.phase).toBe('NIGHT');
    expect(view.players.map(({ id }) => id)).toEqual(seats.map(({ id }) => id).filter((id) => id !== villager.id));
    expect(view.players.map(({ seatNo }) => seatNo)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('gives a wolf whose role was changed by mistake their turn and their choice back', async () => {
    const { seats, act, look, see, deal } = await table(7);
    const [first, second, victim] = seats as [Seat, Seat, Seat];
    const setRole = (seat: Seat, roleKey: string) => act(host, 'moderator.override', { action: 'setRole', playerId: seat.id, roleKey });
    await deal();
    for (const seat of seats) await setRole(seat, seat === first || seat === second ? 'werewolf' : 'villager');
    await act(host, 'game.beginNight');
    for (let n = 0; n < 6 && (await look()).phase === 'NIGHT'; n += 1) await act(host, 'night.next');
    await act(host, 'night.confirm');
    await act(host, 'day.end');
    expect(await look()).toMatchObject({ phase: 'NIGHT', round: 2 });

    const pack = async (seat: Seat) => (await see(seat.headers)).view.nightPrompt?.pack.map(({ name, choice }) => `${name} ${choice}`);
    expect((await act(first.headers, 'night.action', { targetIds: [victim.id] })).ok).toBe(true);
    expect((await setRole(first, 'villager')).ok).toBe(true);
    expect(await pack(first)).toBeUndefined();
    expect(await pack(second)).toEqual(['P2 null']);
    expect((await act(host, 'moderator.override', { action: 'undo' })).ok).toBe(true);
    for (const seat of [first, second]) expect(await pack(seat)).toEqual(['P1 hunt', 'P2 null']);
  });
});

describe('joining', () => {
  it('gives everyone who joins at once their own seat and name', async () => {
    const { join, look } = await table(0);
    const joined = await Promise.all(Array.from({ length: 24 }, (_, n) => join(n % 6 === 0 ? 'Twin' : `G${n}`)));
    const seated = (await look()).players;
    expect(new Set(seated.map(({ seatNo }) => seatNo)).size).toBe(seated.length);
    expect(seated.filter(({ name }) => name === 'Twin')).toHaveLength(1);
    expect(seated.length).toBeLessThanOrEqual(20);
    expect(joined.filter(({ status }) => status === 201)).toHaveLength(seated.length);
    expect(new Set(joined.filter(({ status }) => status !== 201).map(({ error }) => error))).toEqual(new Set(['name_taken', 'room_full'].filter((error) => joined.some((seat) => seat.error === error))));
  });

  it('keeps names short enough to read, and never invisible', async () => {
    const { join, look } = await table(0);
    expect((await join('\u200b\u202e \n')).error).toBe('name_required');
    await join(`  ${'Ada '.repeat(50)}`);
    await join('👨‍👩‍👧'.repeat(30));
    for (const { name } of (await look()).players) expect(Array.from(name).length).toBeLessThanOrEqual(24);
  });

  it('while roles are being dealt ends up either in the game or told that it started', async () => {
    for (let round = 0; round < 6; round += 1) {
      const { deal, join, look, see } = await table(5);
      const [late, dealt] = await Promise.all([join('Late'), deal()]);
      if (!dealt.ok) continue;
      const inGame = (await look()).players.some(({ name }) => name === 'Late');
      expect([late.status, inGame]).toEqual(late.status === 201 ? [201, true] : [409, false]);
      if (late.status === 201) expect((await see(late.headers)).status).toBe(200);
    }
  });
});

describe('a seat', () => {
  it('is not given away once the game has started, whatever the phone believed', async () => {
    const { code, deal } = await table(5);
    await deal();
    const { createPlayer, getRoomByCode } = await import('../server/store.js');
    const { id } = (await getRoomByCode(code))!;
    await expect(createPlayer(id, 'Late')).rejects.toThrow('already_started');
    await expect(createPlayer(id, ' p1 ')).rejects.toThrow('name_taken');
  });
});

describe('two taps at the same moment', () => {
  it('that want the same thing both work', async () => {
    const { seats, act, look, deal } = await table(6);
    await deal();
    await act(host, 'game.beginNight');
    while ((await look()).phase === 'NIGHT') await act(host, 'night.next');
    await act(host, 'night.confirm');
    await act(seats[0]!.headers, 'nomination.make', { nomineeId: seats[1]!.id });
    const seconds = await Promise.all([seats[2]!, seats[3]!].map(({ headers }) => act(headers, 'nomination.second')));
    expect(seconds).toEqual([{ ok: true, phase: 'VOTING' }, { ok: true, phase: 'VOTING' }]);
    for (const { headers } of seats.slice(1)) await act(headers, 'vote.cast', { choice: 'live' });
    const [last, resolve] = await Promise.all([act(seats[0]!.headers, 'vote.cast', { choice: 'live' }), act(host, 'vote.resolve')]);
    expect(resolve!.ok).toBe(true);
    expect(last!.ok || last!.error === 'Voting is not open.').toBe(true);
    expect((await look()).phase).toBe('DAY');
  });
});

describe('changing a name', () => {
  it('works in the lobby, with the same rules as joining', async () => {
    const { seats, act, look, deal } = await table(5);
    const rename = (name: unknown, seat = 0) => act(seats[seat]!.headers, 'player.rename', { name });
    expect(await rename('  Moon\u200b  Child ')).toMatchObject({ ok: true });
    expect((await look()).players[0]!.name).toBe('Moon Child');
    expect(await rename('moon child')).toMatchObject({ ok: true });
    for (const name of ['', ' \u200b ', 7, undefined]) expect(await rename(name)).toEqual({ ok: false, error: 'Write a name first.' });
    expect(await rename('p2')).toEqual({ ok: false, error: 'Someone here already has that name.' });
    expect((await act(host, 'player.rename', { name: 'Host' })).ok).toBe(false);
    // Of two people who want the same name at the same moment, one gets it.
    const both = await Promise.all([rename('Star', 1), rename('star', 2)]);
    expect(both.filter(({ ok }) => ok)).toHaveLength(1);

    await deal();
    expect(await rename('Too Late')).toEqual({ ok: false, error: 'Names can only be changed in the lobby.' });
    expect((await look()).players[0]!.name).toBe('moon child');
  });
});

describe('changing phones', () => {
  it('finds the names of those who are not there, to ask for their seat with', async () => {
    const { code, seats, see, deal } = await table(6);
    await deal();
    for (const { headers } of seats.slice(1)) await see(headers);
    const status = await call<{ away: string[] }>('GET', `/api/rooms/${code}`);
    expect(status.away).toEqual(['P1']);
    expect((await call<{ error: string }>('POST', `/api/rooms/${code}/join`, { name: status.away[0] })).error).toBe('name_taken');
    expect((await call('POST', `/api/rooms/${code}/reconnect-requests`, { name: status.away[0] })).status).toBe(201);
  });

  it('keeps the new phone for the next game too', async () => {
    const { code, seats, act, look, see, deal } = await table(5);
    await deal();
    await act(host, 'game.beginNight');
    const request = await call<{ requestId: string }>('POST', `/api/rooms/${code}/reconnect-requests`, { name: 'P2' });
    expect((await act(host, 'reconnect.decide', { requestId: request.requestId, approve: true })).ok).toBe(true);
    const { token } = await call<{ token: string }>('GET', `/api/rooms/${code}/reconnect-requests/${request.requestId}`);
    const phone = { 'x-player-token': token };
    expect((await see(seats[1]!.headers)).error).toBe('player_removed');
    expect((await see(phone)).view.you.name).toBe('P2');
    await act(host, 'moderator.override', { action: 'endGame', winner: 'village' });
    expect((await act(host, 'game.playAgain')).ok).toBe(true);
    expect((await look()).phase).toBe('DEALING');
    expect((await see(phone)).view.you.name).toBe('P2');
  });
});

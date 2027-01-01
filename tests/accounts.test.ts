import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { AccountView, ModeratorView, PlayerView, SpectatorView, StatsView } from '../shared/views';
import { openMailbox } from './mailbox';
import { MODERATOR_PASSWORD } from './moderatorPassword';

const tempDir = path.join(os.tmpdir(), `moonlit-village-accounts-${randomUUID()}`);
type Headers = Record<string, string>;
type Mailbox = Awaited<ReturnType<typeof openMailbox>>;
let server: Server;
let baseUrl = '';
let host: Headers = {};
let mail: Mailbox;

async function call<T = Record<string, unknown>>(method: string, url: string, headers: Headers = {}, body?: unknown): Promise<{ status: number; body: T & { error?: string } }> {
  const res = await fetch(`${baseUrl}/api${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as T & { error?: string } };
}

const mailOn = () => Object.assign(process.env, { MAIL_USER: 'village@gmail.com', MAIL_PASSWORD: 'abcd efgh ijkl mnop', MAIL_HOST: '127.0.0.1', MAIL_PORT: String(mail.port) });
const mailOff = () => {
  for (const key of ['MAIL_USER', 'MAIL_PASSWORD', 'MAIL_HOST', 'MAIL_PORT']) delete process.env[key];
};

beforeAll(async () => {
  fs.mkdirSync(tempDir, { recursive: true });
  process.env.DATA_DIR = tempDir;
  mail = await openMailbox();
  const { createApp } = await import('../server/app.js');
  const { createPollCapture } = await import('../server/httpTransport.js');
  server = createServer(createApp(createPollCapture().io));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  host = { 'x-moderator-session': (await call<{ token: string }>('POST', '/moderator/auth', {}, { password: MODERATOR_PASSWORD })).body.token };
});

afterAll(async () => {
  mailOff();
  mail.close();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await (await import('../server/db.js')).db.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

const PASSWORD = 'correct horse';
type Session = { token: string; account: AccountView };
const register = (email: string, username: string, password = PASSWORD, language = 'en') =>
  call<{ ticket: string }>('POST', '/account/register', {}, { email, username, password, language });
const verify = (ticket: string, code = '') => call<Session>('POST', '/account/verify', {}, { ticket, code });
const logIn = (login: string, password = PASSWORD) => call<Session>('POST', '/account/login', {}, { login, password });
const as = (token: string): Headers => ({ 'x-account-token': token });
const me = async (token: string) => (await call<{ on: boolean; account: AccountView | null }>('GET', '/account', as(token))).body;
/** As if the time had passed that someone has to wait for another letter. */
const forgetLimits = async () => (await import('../server/db.js')).db.execute('DELETE FROM rate_limits');

async function member(username: string): Promise<string> {
  const email = `${username}@gmail.com`;
  const { body } = await register(email, username);
  const made = await verify(body.ticket, mail.last(email)!.code);
  expect(made.status).toBe(201);
  return made.body.token;
}

async function room() {
  const { code } = (await call<{ code: string }>('POST', '/rooms', host, {})).body;
  const join = (name: string, token?: string) =>
    call<{ playerId: string; token: string; seatNo: number }>('POST', `/rooms/${code}/join`, token ? as(token) : {}, { name });
  const watch = (name: string, token?: string) =>
    call<{ spectatorId: string; token: string }>('POST', `/rooms/${code}/spectate`, token ? as(token) : {}, { name });
  const act = async (event: string, payload: unknown = {}) =>
    (await call<{ ack: { ok: boolean; error?: string }; view: ModeratorView }>('POST', `/rooms/${code}/action`, host, { event, payload })).body;
  const look = async <V = PlayerView>(headers: Headers) => (await call<{ view: V }>('GET', `/rooms/${code}/state`, headers)).body;
  return { code, join, watch, act, look };
}

describe('without a mail account', () => {
  it('there are no accounts, and a nickname is enough', async () => {
    mailOff();
    expect((await call('GET', '/account')).body).toEqual({ on: false, account: null });
    expect(await register('ada@gmail.com', 'ada')).toMatchObject({ status: 404, body: { error: 'accounts_off' } });
    expect((await (await room()).join('Ada')).status).toBe(201);
  });
});

describe('an account', () => {
  it('is made with a code from the Gmail it belongs to', async () => {
    mailOn();
    const asked = await register('Ada.Lovelace@gmail.com', 'Ada_99');
    expect(asked.status).toBe(200);
    const letter = mail.last('ada.lovelace@gmail.com')!;
    expect(letter.subject).toBe(`${letter.code} is your Moonlit Village code`);
    expect(JSON.stringify(asked.body)).not.toContain(letter.code!);
    // Not before the code has been typed in.
    expect((await logIn('Ada_99')).status).toBe(401);

    const made = await verify(asked.body.ticket, letter.code);
    expect(made).toMatchObject({ status: 201, body: { account: { email: 'ada.lovelace@gmail.com', username: 'Ada_99' } } });
    expect(await me(made.body.token)).toEqual({ on: true, account: { email: 'ada.lovelace@gmail.com', username: 'Ada_99' } });
    expect((await verify(asked.body.ticket, letter.code)).body.error).toBe('wrong_code');

    // By name or address, as Gmail would take it.
    for (const login of ['ada_99', 'ADA_99', 'adalovelace@gmail.com', 'Ada.Love.Lace+game@googlemail.com']) expect((await logIn(login)).status, login).toBe(200);
    expect(await logIn('Ada_99', 'wrong horse')).toMatchObject({ status: 401, body: { error: 'wrong_login' } });
    expect(await logIn('nobody')).toMatchObject({ status: 401, body: { error: 'wrong_login' } });

    await call('POST', '/account/logout', as(made.body.token));
    expect((await me(made.body.token)).account).toBeNull();

    const { rows } = await (await import('../server/db.js')).db.execute('SELECT password_hash FROM accounts');
    expect(String(rows[0]!.password_hash)).toMatch(/^scrypt:/);
    const stored = fs.readdirSync(tempDir).map((file) => fs.readFileSync(path.join(tempDir, file)).toString('latin1')).join('');
    expect(stored).not.toContain(PASSWORD);
  });

  it('needs a Gmail address, a free username and a password that is long enough', async () => {
    mailOn();
    const sent = mail.letters.length;
    for (const email of ['ada@yahoo.com', 'ada', '@gmail.com', 'a b@gmail.com', 'ada@gmail.com.evil.com', 'x@evil.com,ada@gmail.com', 'ada@gmail.com\nBcc: x@y.z', 7]) {
      expect((await register(email as string, 'someone')).body.error, String(email)).toBe('invalid_email');
    }
    for (const username of ['ab', 'a'.repeat(17), 'two words', 'เอด้า', '<b>', '']) expect((await register('new@gmail.com', username)).body.error, username).toBe('invalid_username');
    for (const username of ['ADA_99', 'moderator', 'Admin']) expect((await register('new@gmail.com', username)).body.error).toBe('username_taken');
    for (const password of ['short', '', 'x'.repeat(129)]) expect((await register('new@gmail.com', 'newone', password)).body.error).toBe('weak_password');
    expect(mail.letters).toHaveLength(sent);
  });

  it('is not given to whoever guesses, or answers with a code of their own', async () => {
    mailOn();
    const { ticket } = (await register('ben@gmail.com', 'ben')).body;
    const code = mail.last('ben@gmail.com')!.code!;
    const wrong = code === '000000' ? '000001' : '000000';
    for (let guess = 0; guess < 5; guess += 1) expect((await verify(ticket, wrong)).body.error).toBe('wrong_code');
    expect((await verify(ticket, code)).body.error).toBe('wrong_code');

    await forgetLimits();
    const mine = (await register('ben@gmail.com', 'ben')).body.ticket;
    const mineCode = mail.last('ben@gmail.com')!.code!;
    await forgetLimits();
    // A stranger signs up with the same address. Their password must not end up under Ben's code.
    const theirs = (await register('ben@gmail.com', 'stranger', 'their password')).body.ticket;
    expect((await verify(theirs, mineCode)).body.error).toBe(mineCode === mail.last('ben@gmail.com')!.code ? undefined : 'wrong_code');
    expect((await call('POST', '/account/reset', {}, { ticket: mine, code: mineCode, password: 'another password' })).body.error).toBe('wrong_code');
    expect((await verify(mine, mineCode)).body.account).toMatchObject({ username: 'ben' });
  });

  it('is not told apart from an unknown one, except in the mailbox itself', async () => {
    mailOn();
    await forgetLimits();
    const again = await register('b.e.n@gmail.com', 'other');
    expect(again).toMatchObject({ status: 200, body: { ticket: expect.stringMatching(/^[\w-]{32}$/) } });
    const letter = mail.last('ben@gmail.com')!;
    expect(letter.subject).toBe('You already have a Moonlit Village account');
    expect(letter.text).toContain('Your username is ben');
    expect(letter.code).toBeUndefined();
    const sent = mail.letters.length;
    const unknown = await call<{ ticket: string }>('POST', '/account/forgot', {}, { email: 'unknown@gmail.com' });
    expect(unknown).toMatchObject({ status: 200, body: { ticket: expect.stringMatching(/^[\w-]{32}$/) } });
    expect(mail.letters).toHaveLength(sent);
  });

  it('gets a new password by email, which ends every login before it', async () => {
    mailOn();
    await forgetLimits();
    const before = (await logIn('ben')).body.token;
    const { ticket } = (await call<{ ticket: string }>('POST', '/account/forgot', {}, { email: 'ben@gmail.com', language: 'th' })).body;
    const letter = mail.last('ben@gmail.com')!;
    expect(letter.subject).toBe(`${letter.code} คือรหัส Moonlit Village ของคุณ`);
    expect((await call('POST', '/account/reset', {}, { ticket, code: letter.code, password: 'short' })).body.error).toBe('weak_password');
    const back = await call<Session>('POST', '/account/reset', {}, { ticket, code: letter.code, password: 'รหัสผ่านใหม่' });
    expect(back.body.account.username).toBe('ben');
    expect((await me(before)).account).toBeNull();
    expect((await me(back.body.token)).account).not.toBeNull();
    expect((await logIn('ben')).status).toBe(401);
    expect((await logIn('ben', 'รหัสผ่านใหม่')).status).toBe(200);
  });

  it('can ask for another code without filling in everything again', async () => {
    mailOn();
    await forgetLimits();
    const resend = (ticket: string) => call('POST', '/account/resend', {}, { ticket });
    const { ticket } = (await register('pat@gmail.com', 'pat', PASSWORD, 'th')).body;
    const first = mail.last('pat@gmail.com')!.code!;
    expect(await resend(ticket)).toMatchObject({ status: 429, body: { error: 'wait_for_mail' } });
    for (let guess = 0; guess < 5; guess += 1) await verify(ticket, '12345');
    await forgetLimits();
    expect((await resend(ticket)).status).toBe(200);
    const second = mail.last('pat@gmail.com')!;
    expect(second.subject).toContain('คือรหัส');
    if (first !== second.code) expect((await verify(ticket, first)).body.error).toBe('wrong_code');
    expect((await verify(ticket, second.code)).body.account).toMatchObject({ username: 'pat' });
    // Used up, made up, or of an address that is known already: nobody can tell, and no letter goes out.
    const sent = mail.letters.length;
    await forgetLimits();
    for (const other of [ticket, 'made up']) {
      expect((await resend(other)).status).toBe(200);
      expect((await resend(other)).body.error).toBe('wait_for_mail');
    }
    expect(mail.letters).toHaveLength(sent);
  });

  it('cannot be flooded with letters or guesses, and says when the mail is down', async () => {
    mailOn();
    await forgetLimits();
    await register('cora@gmail.com', 'cora');
    expect(await register('c.ora+2@gmail.com', 'cora')).toMatchObject({ status: 429, body: { error: 'wait_for_mail' } });
    const tries = [];
    for (let guess = 0; guess < 11; guess += 1) tries.push((await logIn('ada_99', `guess ${guess}`)).status);
    expect(tries).toEqual([...Array<number>(10).fill(401), 429]);
    expect((await logIn('ada_99')).body.error).toBe('too_many_tries');

    await forgetLimits();
    mail.refuse(true);
    expect(await register('dex@gmail.com', 'dex')).toMatchObject({ status: 503, body: { error: 'mail_failed' } });
    mail.refuse(false);
  });
});

describe('a seat with an account', () => {
  it('needs one to play and to watch, and is given back on any device', async () => {
    mailOn();
    await forgetLimits();
    const [eli, fay] = [await member('eli'), await member('fay')];
    const { code, join, watch, act, look } = await room();
    expect(await join('Eli')).toMatchObject({ status: 401, body: { error: 'account_required' } });
    expect(await join('Eli', 'made up')).toMatchObject({ status: 401, body: { error: 'account_required' } });

    const first = (await join('Eli', eli)).body;
    expect(await join('eli', fay)).toMatchObject({ status: 409, body: { error: 'name_taken' } });
    // The same person once more: one seat, under the new nickname, and the phone before is out.
    const [second, third] = await Promise.all([join('Elias', eli), join('Elias', eli)]);
    for (const answer of [second!, third!]) expect(answer.body).toMatchObject({ playerId: first.playerId, seatNo: 1 });
    expect((await call('GET', `/rooms/${code}/state`, { 'x-player-token': first.token })).body.error).toBe('player_removed');
    const last = (await join('Elias', eli)).body;
    expect((await look({ 'x-player-token': last.token })).view).toMatchObject({ you: { name: 'Elias' }, players: [{ name: 'Elias', username: 'eli' }] });

    await join('Fay', fay);
    for (const username of ['gus', 'hal', 'ida']) await join(username.toUpperCase(), await member(username));
    expect((await act('game.start', { roleCounts: { werewolf: 1, villager: 4 } })).ack.ok).toBe(true);

    // In the middle of a game as well, and without asking the moderator.
    const back = await join('Whatever', eli);
    expect(back.body).toMatchObject({ playerId: first.playerId });
    expect((await look({ 'x-player-token': back.body.token })).view.you.name).toBe('Elias');
    expect((await call('POST', `/rooms/${code}/reconnect-requests`, {}, { name: 'Fay' })).status).toBe(404);
    expect((await call<{ away: string[] }>('GET', `/rooms/${code}`)).body.away).toEqual([]);

    const joe = await member('joe');
    expect((await watch('Joe')).status).toBe(401);
    expect((await join('Fay', joe)).body.error).toBe('already_started');
    const [there, again] = [(await watch('Joe', joe)).body, (await watch('Joe', joe)).body];
    expect(again.spectatorId).toBe(there.spectatorId);

    // Everyone sees usernames, and nobody an address or what belongs to the account.
    const views = [(await act('client.sync')).view, (await look({ 'x-player-token': back.body.token })).view, (await look<SpectatorView>({ 'x-spectator-token': again.token })).view];
    for (const view of views) {
      expect(view.players.map(({ name, username }) => `${name} ${username}`)).toEqual(['Elias eli', 'Fay fay', 'GUS gus', 'HAL hal', 'IDA ida']);
      expect(JSON.stringify(view)).not.toMatch(/gmail|accountId|account_id|tokenHash|scrypt/);
    }
    expect((views[0] as ModeratorView).spectators).toMatchObject([{ name: 'Joe', username: 'joe' }]);

    // The account stays with the seat in the next game, and comes along from watching.
    await act('moderator.override', { action: 'endGame', winner: 'village' });
    const next = await act('game.playAgain', { spectatorIds: [there.spectatorId], roleCounts: { werewolf: 1, villager: 5 } });
    expect(next.view.players.map(({ username }) => username)).toEqual(['eli', 'fay', 'gus', 'hal', 'ida', 'joe']);
    await act('game.toLobby');
    expect((await act('client.sync')).view.players.map(({ username }) => username)).toEqual(['eli', 'fay', 'gus', 'hal', 'ida', 'joe']);
  });

  it('collects wins for the account under any nickname, and starts fresh', async () => {
    mailOff();
    // A game from before there were accounts.
    const old = await room();
    for (const name of ['Kim', 'Lee', 'Max', 'Noa', 'Oli']) await old.join(name);
    await old.act('game.start', { roleCounts: { werewolf: 1, villager: 4 } });
    await old.act('moderator.override', { action: 'endGame', winner: 'village' });
    const stats = async () => (await call<StatsView>('GET', '/stats', host)).body;
    expect((await stats()).leaderboard.map(({ name }) => name)).toEqual(expect.arrayContaining(['Kim', 'Noa']));

    mailOn();
    await forgetLimits();
    const usernames = ['kim', 'lee', 'max', 'noa', 'oli'];
    const tokens = [];
    for (const username of usernames) tokens.push(await member(username));
    const before = (await stats()).leaderboard;
    expect(before.map(({ username }) => username)).not.toContain('kim');
    expect(before.every(({ username }) => username)).toBe(true);
    for (const [night, names] of [['Kim', 'Lee', 'Max', 'Noa', 'Oli'], ['The Wolf', 'Kim', 'Max', 'Noa', 'Oli']].entries()) {
      const { join, act } = await room();
      for (const [index, token] of tokens.entries()) await join(names[index]!, token);
      const { view } = await act('game.start', { roleCounts: { werewolf: 1, villager: 4 } });
      for (const [index, { id }] of view.players.entries()) await act('moderator.override', { action: 'setRole', playerId: id, roleKey: index === 0 ? 'werewolf' : 'villager' });
      await act('moderator.override', { action: 'endGame', winner: night === 0 ? 'wolf' : 'village' });
    }
    const board = await stats();
    expect(board.byAccount).toBe(true);
    const of = (username: string) => board.leaderboard.find((person) => person.username === username);
    expect(of('kim')).toMatchObject({ name: 'The Wolf', games: 2, wins: 1, topRole: 'werewolf' });
    expect(of('lee')).toMatchObject({ name: 'Kim', games: 2, wins: 1 });
    expect(board.games[0]!.players[0]).toMatchObject({ name: 'The Wolf', username: 'kim' });
    // The old game is still there to read.
    expect(board.games.some(({ players }) => players.some(({ name, username }) => name === 'Noa' && !username))).toBe(true);
    expect(JSON.stringify(board)).not.toMatch(/gmail|accountId/);
    const record = async (token: string) => (await call('GET', '/account/record', as(token))).body;
    expect(await record(tokens[0]!)).toMatchObject({ games: 2, wins: 1, people: board.leaderboard.length, rank: board.leaderboard.findIndex(({ username }) => username === 'kim') + 1 });
    expect(await record(await member('newcomer'))).toMatchObject({ games: 0, wins: 0, rank: 0 });
    expect((await call('GET', '/account/record')).status).toBe(401);

    // Gone for good, with the right password only.
    expect((await call('DELETE', '/account', as(tokens[0]!), { password: 'wrong horse' })).status).toBe(401);
    expect((await call('DELETE', '/account', as(tokens[0]!), { password: PASSWORD })).status).toBe(200);
    expect((await me(tokens[0]!)).account).toBeNull();
    const after = await stats();
    expect(after.leaderboard.map(({ username }) => username)).not.toContain('kim');
    expect(after.games[0]!.players[0]).toMatchObject({ name: 'The Wolf', username: null });
    await forgetLimits();
    expect((await register('kim@gmail.com', 'kim')).status).toBe(200);
  });
});

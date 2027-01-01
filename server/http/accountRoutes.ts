import type { Request, Router } from 'express';
import { isGmail, isPassword, isUsername, MAX_PASSWORD, type AccountRecord } from '../../shared/accounts.js';
import type { AccountView } from '../../shared/views.js';
import { hashPassword } from '../auth.js';
import type { Language } from '../game/types.js';
import { accountsOn, codeLetter, knownLetter, pretendToSend, sendMail } from '../mail.js';
import {
  changePassword,
  createAccount,
  createAccountSession,
  createCode,
  deleteAccount,
  emptyTicket,
  endAccountSession,
  findAccountByEmail,
  getAccountByToken,
  isUsernameTaken,
  isWithinLimit,
  loadStats,
  logIn,
  mailboxKey,
  normalizeLanguage,
  redeemCode,
  renewCode,
  ticketMailbox,
  type Account,
} from '../store.js';
import { readBody } from './access.js';
import { fail, route } from './errors.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
/** Names that would pass for someone in charge. */
const RESERVED = new Set(['moderator', 'admin', 'administrator', 'host', 'system', 'moonlit', 'you']);

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

function readEmail(value: unknown): string {
  const email = textOf(value).trim();
  return isGmail(email) ? email.toLowerCase() : fail(400, 'invalid_email');
}

function readNewPassword(value: unknown): string {
  const password = textOf(value);
  return isPassword(password) ? password : fail(400, 'weak_password');
}

/** Vercel names the visitor itself. Elsewhere it is whoever is connected. */
const addressOf = (req: Request) => req.header('x-real-ip') ?? req.socket.remoteAddress ?? '';

export const accountToken = (req: Request): string | undefined => req.header('x-account-token')?.trim() || undefined;

/** Who is logged in. Null where there are no accounts, and a refusal where there are and nobody is. */
export async function requireAccount(req: Request): Promise<Account | null> {
  if (!accountsOn()) return null;
  return (await getAccountByToken(accountToken(req))) ?? fail(401, 'account_required');
}

const show = ({ email, username }: Account): AccountView => ({ email, username });

/** Signing up with a code by email, logging in, and everything to get back in or out. */
export function accountRoutes(router: Router): void {
  /** A table shares one connection, so an address may ask for many letters. A mailbox gets few. */
  const mayWrite = async (req: Request, email: string) => {
    const mailbox = mailboxKey(email);
    if (!(await isWithinLimit(`mail-soon:${mailbox}`, 1, 45 * 1000))) fail(429, 'wait_for_mail');
    const allowed = await Promise.all([
      isWithinLimit(`mail:${mailbox}`, 6, HOUR),
      isWithinLimit(`mail-from:${addressOf(req)}`, 60, HOUR),
      // Gmail takes 500 a day.
      isWithinLimit('mail-all', 450, 24 * HOUR),
    ]);
    if (allowed.includes(false)) fail(429, 'too_many_mails');
  };
  const post = async (to: string, letter: Parameters<typeof sendMail>[1]) => {
    await sendMail(to, letter).catch((error: unknown) => {
      // Without the address: logs are no place for it.
      console.error('A letter could not be sent:', error instanceof Error ? error.message.replaceAll(to, '…') : 'unknown reason');
      fail(503, 'mail_failed');
    });
  };
  const start = async (account: Account) => ({ token: await createAccountSession(account.id), account: show(account) });
  const requireAccounts = () => {
    if (!accountsOn()) fail(404, 'accounts_off');
  };

  router.get(
    '/account',
    route(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const account = accountsOn() ? await getAccountByToken(accountToken(req)) : undefined;
      res.json({ on: accountsOn(), account: account ? show(account) : null });
    }),
  );

  router.post(
    '/account/register',
    route(async (req, res) => {
      requireAccounts();
      const body = readBody(req);
      const language: Language = normalizeLanguage(textOf(body.language));
      const email = readEmail(body.email);
      const username = textOf(body.username).trim();
      if (!isUsername(username)) fail(400, 'invalid_username');
      const password = readNewPassword(body.password);
      if (RESERVED.has(username.toLowerCase()) || (await isUsernameTaken(username))) fail(409, 'username_taken');
      await mayWrite(req, email);
      const known = await findAccountByEmail(email);
      if (known) {
        await post(known.email, knownLetter(known.username, language));
        res.json({ ticket: emptyTicket() });
        return;
      }
      const { ticket, code } = await createCode('register', { email, username, passwordHash: await hashPassword(password), language });
      await post(email, codeLetter('register', code, language));
      res.json({ ticket });
    }),
  );

  router.post(
    '/account/resend',
    route(async (req, res) => {
      requireAccounts();
      const ticket = textOf(readBody(req).ticket);
      const mailbox = await ticketMailbox(ticket);
      if (mailbox) {
        await mayWrite(req, mailbox);
        const { purpose, payload, code } = (await renewCode(ticket)) ?? fail(400, 'wrong_code');
        await post(payload.email, codeLetter(purpose, code, payload.language ?? 'en'));
      } else {
        // The ticket of an address that gets no codes. It has to wait as well, or that would show.
        if (!(await isWithinLimit(`mail-soon:${ticket}`, 1, 45 * 1000))) fail(429, 'wait_for_mail');
        await pretendToSend();
      }
      res.json({ ok: true });
    }),
  );

  router.post(
    '/account/verify',
    route(async (req, res) => {
      requireAccounts();
      const { ticket, code } = readBody(req);
      const payload = (await redeemCode('register', textOf(ticket), textOf(code).trim())) ?? fail(400, 'wrong_code');
      const account = (await createAccount(payload)) ?? fail(409, 'username_taken');
      res.status(201).json(await start(account));
    }),
  );

  router.post(
    '/account/login',
    route(async (req, res) => {
      requireAccounts();
      const body = readBody(req);
      const [login, password] = [textOf(body.login).trim(), textOf(body.password)];
      if (!login || !password || password.length > MAX_PASSWORD) fail(401, 'wrong_login');
      const who = login.includes('@') ? mailboxKey(login) : login.toLowerCase();
      const allowed = await Promise.all([
        isWithinLimit(`login:${who}:${addressOf(req)}`, 10, 15 * MINUTE),
        isWithinLimit(`login:${who}`, 60, 15 * MINUTE),
        isWithinLimit(`login-from:${addressOf(req)}`, 150, 15 * MINUTE),
      ]);
      if (allowed.includes(false)) fail(429, 'too_many_tries');
      res.json(await start((await logIn(login, password)) ?? fail(401, 'wrong_login')));
    }),
  );

  router.post(
    '/account/forgot',
    route(async (req, res) => {
      requireAccounts();
      const body = readBody(req);
      const email = readEmail(body.email);
      await mayWrite(req, email);
      const account = await findAccountByEmail(email);
      // The answer is the same for an address that nobody signed up with.
      if (!account) {
        await pretendToSend();
        res.json({ ticket: emptyTicket() });
        return;
      }
      const language = normalizeLanguage(textOf(body.language));
      const { ticket, code } = await createCode('reset', { email: account.email, language });
      await post(account.email, codeLetter('reset', code, language));
      res.json({ ticket });
    }),
  );

  router.post(
    '/account/reset',
    route(async (req, res) => {
      requireAccounts();
      const { ticket, code, password } = readBody(req);
      const next = readNewPassword(password);
      const payload = (await redeemCode('reset', textOf(ticket), textOf(code).trim())) ?? fail(400, 'wrong_code');
      const account = (await findAccountByEmail(payload.email)) ?? fail(400, 'wrong_code');
      await changePassword(account.id, await hashPassword(next));
      res.json(await start(account));
    }),
  );

  router.get(
    '/account/record',
    route(async (req, res) => {
      const account = (await requireAccount(req)) ?? fail(404, 'accounts_off');
      const { leaderboard } = await loadStats();
      const at = leaderboard.findIndex(({ username }) => username === account.username);
      const own = leaderboard[at];
      const record: AccountRecord = { games: own?.games ?? 0, wins: own?.wins ?? 0, rank: at + 1, people: leaderboard.length };
      res.setHeader('Cache-Control', 'no-store');
      res.json(record);
    }),
  );

  router.post(
    '/account/logout',
    route(async (req, res) => {
      await endAccountSession(accountToken(req));
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/account',
    route(async (req, res) => {
      const account = (await requireAccount(req)) ?? fail(404, 'accounts_off');
      if (!(await isWithinLimit(`delete:${account.id}`, 10, 15 * MINUTE))) fail(429, 'too_many_tries');
      // Someone else who picks up the phone cannot do this.
      if (!(await logIn(account.username, textOf(readBody(req).password)))) fail(401, 'wrong_login');
      await deleteAccount(account.id);
      res.json({ ok: true });
    }),
  );
}

import { randomInt, randomUUID } from 'node:crypto';
import { all, batch, get, run } from '../db.js';
import { generateSecret, hashSecret, verifyPassword } from '../auth.js';
import type { Language } from '../game/types.js';
import { normalizeLanguage } from './common.js';

const SESSION_TTL_MS = 180 * 24 * 60 * 60 * 1000;
const CODE_TTL_MS = 10 * 60 * 1000;
/** Wrong guesses before a code is worth nothing. */
const CODE_TRIES = 5;

export interface Account {
  id: string;
  email: string;
  username: string;
}

interface AccountRow extends Account {
  password_hash: string;
}

/** The same mailbox, however it is written: Gmail ignores case, dots and what follows a plus. */
export function mailboxKey(email: string): string {
  const [local = '', domain = ''] = email.toLowerCase().split('@');
  return `${local.split('+')[0]!.replaceAll('.', '')}@${domain === 'googlemail.com' ? 'gmail.com' : domain}`;
}

const usernameKey = (username: string) => username.toLowerCase();

export async function isUsernameTaken(username: string): Promise<boolean> {
  return Boolean(await get('SELECT 1 FROM accounts WHERE username_key = ?', usernameKey(username)));
}

export async function findAccountByEmail(email: string): Promise<Account | undefined> {
  return get<AccountRow>('SELECT id, email, username FROM accounts WHERE email_key = ?', mailboxKey(email));
}

/* ---------- codes sent by email ---------- */

export type CodePurpose = 'register' | 'reset';

/** What a code is for, kept until it has been typed in. */
export interface CodePayload {
  email: string;
  username?: string;
  passwordHash?: string;
  language?: Language;
}

const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/** Looks like a real one. For an address that gets no code, which nobody should be able to tell. */
export const emptyTicket = (): string => generateSecret();

/**
 * The code goes to the mailbox and the ticket to the page that asked. Only both
 * together work, so nobody can slip their own password under someone else's code.
 */
export async function createCode(purpose: CodePurpose, payload: CodePayload): Promise<{ ticket: string; code: string }> {
  const ticket = generateSecret();
  const code = newCode();
  await run(
    'INSERT INTO account_codes (ticket_hash, purpose, code_hash, payload_json, tries, expires_at) VALUES (?, ?, ?, ?, 0, ?)',
    hashSecret(ticket),
    purpose,
    hashSecret(`${ticket}:${code}`),
    JSON.stringify(payload),
    Date.now() + CODE_TTL_MS,
  );
  return { ticket, code };
}

/** Another code for a ticket, which ends the one before. Null for a ticket that nothing belongs to. */
export async function renewCode(ticket: string): Promise<{ purpose: CodePurpose; payload: CodePayload; code: string } | null> {
  const row = await get<{ purpose: CodePurpose; payload_json: string }>(
    'SELECT purpose, payload_json FROM account_codes WHERE ticket_hash = ?',
    hashSecret(ticket),
  );
  if (!row) return null;
  const code = newCode();
  await run(
    'UPDATE account_codes SET code_hash = ?, tries = 0, expires_at = ? WHERE ticket_hash = ?',
    hashSecret(`${ticket}:${code}`),
    Date.now() + CODE_TTL_MS,
    hashSecret(ticket),
  );
  return { purpose: row.purpose, payload: JSON.parse(row.payload_json) as CodePayload, code };
}

/** Whose mailbox a ticket belongs to. */
export async function ticketMailbox(ticket: string): Promise<string | undefined> {
  const row = await get<{ payload_json: string }>('SELECT payload_json FROM account_codes WHERE ticket_hash = ?', hashSecret(ticket));
  return row && (JSON.parse(row.payload_json) as CodePayload).email;
}

/** Hands out what the code was for, once. Null when it is wrong, old or guessed at too often. */
export async function redeemCode(purpose: CodePurpose, ticket: string, code: string): Promise<CodePayload | null> {
  const ticketHash = hashSecret(ticket);
  // Counted before it is looked at, so that many guesses at once count as many.
  const counted = await run(
    'UPDATE account_codes SET tries = tries + 1 WHERE ticket_hash = ? AND purpose = ? AND tries < ? AND expires_at > ?',
    ticketHash,
    purpose,
    CODE_TRIES,
    Date.now(),
  );
  if (counted === 0) return null;
  const row = await get<{ payload_json: string }>(
    'SELECT payload_json FROM account_codes WHERE ticket_hash = ? AND code_hash = ?',
    ticketHash,
    hashSecret(`${ticket}:${code}`),
  );
  if (!row || (await run('DELETE FROM account_codes WHERE ticket_hash = ?', ticketHash)) === 0) return null;
  return JSON.parse(row.payload_json) as CodePayload;
}

/* ---------- accounts ---------- */

/** Undefined when the address or the username was taken in the meantime. */
export async function createAccount({ email, username = '', passwordHash = '', language }: CodePayload): Promise<Account | undefined> {
  const id = randomUUID();
  const made = await run(
    `INSERT OR IGNORE INTO accounts (id, email, email_key, username, username_key, password_hash, language, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    email,
    mailboxKey(email),
    username,
    usernameKey(username),
    passwordHash,
    normalizeLanguage(language),
    Date.now(),
  );
  return made > 0 ? { id, email, username } : undefined;
}

/** Takes an email address or a username. */
export async function logIn(login: string, password: string): Promise<Account | undefined> {
  const row = await get<AccountRow>(
    'SELECT id, email, username, password_hash FROM accounts WHERE email_key = ? OR username_key = ?',
    login.includes('@') ? mailboxKey(login) : '',
    usernameKey(login),
  );
  // Without an account it takes as long as with a wrong password.
  const fits = await verifyPassword(password, row?.password_hash);
  return row && fits ? { id: row.id, email: row.email, username: row.username } : undefined;
}

/** A new password ends every session, as whoever needed one may have lost a phone. */
export async function changePassword(accountId: string, passwordHash: string): Promise<void> {
  await batch([
    { sql: 'UPDATE accounts SET password_hash = ? WHERE id = ?', args: [passwordHash, accountId] },
    { sql: 'DELETE FROM account_sessions WHERE account_id = ?', args: [accountId] },
  ]);
}

/** Forgets someone. The games they played stay, under the nickname only, and no longer count for anyone. */
export async function deleteAccount(accountId: string): Promise<void> {
  const args = [accountId];
  await batch([
    { sql: 'UPDATE players SET account_id = NULL, username = NULL WHERE account_id = ?', args },
    { sql: 'UPDATE spectators SET account_id = NULL, username = NULL WHERE account_id = ?', args },
    { sql: 'DELETE FROM account_sessions WHERE account_id = ?', args },
    { sql: 'DELETE FROM accounts WHERE id = ?', args },
  ]);
}

/** Usernames by account. */
export async function listUsernames(): Promise<Map<string, string>> {
  const rows = await all<{ id: string; username: string }>('SELECT id, username FROM accounts');
  return new Map(rows.map(({ id, username }) => [id, username]));
}

/* ---------- sessions ---------- */

export async function createAccountSession(accountId: string): Promise<string> {
  const token = generateSecret();
  await run(
    'INSERT INTO account_sessions (token_hash, account_id, expires_at) VALUES (?, ?, ?)',
    hashSecret(token),
    accountId,
    Date.now() + SESSION_TTL_MS,
  );
  return token;
}

export async function getAccountByToken(token: string | undefined): Promise<Account | undefined> {
  if (!token) return undefined;
  return get<Account>(
    `SELECT accounts.id, email, username FROM account_sessions JOIN accounts ON accounts.id = account_id
     WHERE token_hash = ? AND expires_at > ?`,
    hashSecret(token),
    Date.now(),
  );
}

export async function endAccountSession(token: string | undefined): Promise<void> {
  if (token) await run('DELETE FROM account_sessions WHERE token_hash = ?', hashSecret(token));
}

/* ---------- limits ---------- */

/** Counts one more of something. False once there were more than `most` within the time. Names are kept as a hash. */
export async function isWithinLimit(name: string, most: number, withinMs: number): Promise<boolean> {
  const now = Date.now();
  const row = await get<{ count: number }>(
    `INSERT INTO rate_limits (key, count, resets_at) VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN resets_at <= ? THEN 1 ELSE count + 1 END,
       resets_at = CASE WHEN resets_at <= ? THEN excluded.resets_at ELSE resets_at END
     RETURNING count`,
    hashSecret(name),
    now + withinMs,
    now,
    now,
  );
  return Number(row?.count ?? 1) <= most;
}

export async function pruneAccountLeftovers(): Promise<void> {
  const now = Date.now();
  await batch([
    // A while longer than they work, so that a page left open can still ask for another.
    { sql: 'DELETE FROM account_codes WHERE expires_at < ?', args: [now - 24 * 60 * 60 * 1000] },
    { sql: 'DELETE FROM account_sessions WHERE expires_at < ?', args: [now] },
    { sql: 'DELETE FROM rate_limits WHERE resets_at < ?', args: [now] },
  ]);
}

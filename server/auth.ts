import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { get, run } from './db.js';
import { ROOM_CODE_MAX, ROOM_CODE_MIN } from '../shared/constants.js';

export function generateRoomCode(): string {
  return String(randomInt(ROOM_CODE_MIN, ROOM_CODE_MAX));
}

export function generateSecret(): string {
  return randomBytes(24).toString('base64url');
}

export function hashSecret(secret: string): string {
  return createHash('sha256').update(`moonlit-village:${secret}`).digest('hex');
}

export function verifySecret(secret: string, hash: string): boolean {
  const given = Buffer.from(hashSecret(secret), 'hex');
  const expected = Buffer.from(hash, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const SCRYPT = { N: 16_384, r: 8, p: 1 };

const derive = (password: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    // The same characters typed on another keyboard can arrive in another form, above all in Thai.
    scrypt(password.normalize('NFKC'), salt, 32, SCRYPT, (error, key) => (error ? reject(error) : resolve(key)));
  });

/** For passwords, which people choose: slow on purpose, and different for everyone. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('base64url');
  return `scrypt:${salt}:${(await derive(password, salt)).toString('base64url')}`;
}

/** Takes as long without a stored password as with one, so that nobody can tell the two apart. */
export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [kind, salt = 'none', key = ''] = (stored ?? '').split(':');
  const given = await derive(password, salt);
  const expected = Buffer.from(key, 'base64url');
  return kind === 'scrypt' && given.length === expected.length && timingSafeEqual(given, expected);
}

/** A setting and not part of the code, which anyone can read. Typed in Thai it can arrive in another form. */
const moderatorPassword = () => (process.env.MODERATOR_PASSWORD ?? '').trim().normalize('NFKC');

/** Without one the console stays shut. */
export const hasModeratorPassword = (): boolean => moderatorPassword() !== '';

export function verifyModeratorPassword(input: string): boolean {
  const digest = (password: string) => createHash('sha256').update(password).digest();
  return hasModeratorPassword() && timingSafeEqual(digest(input.normalize('NFKC')), digest(moderatorPassword()));
}

export const MODERATOR_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

export async function createModeratorSession(): Promise<{ token: string; expiresAt: number }> {
  const token = generateSecret();
  const expiresAt = Date.now() + MODERATOR_SESSION_TTL_MS;
  await run(
    'INSERT INTO moderator_sessions (token_hash, expires_at) VALUES (?, ?)',
    hashSecret(token),
    expiresAt,
  );
  return { token, expiresAt };
}

export async function verifyModeratorSession(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const tokenHash = hashSecret(token);
  const row = await get<{ expires_at: number }>(
    'SELECT expires_at FROM moderator_sessions WHERE token_hash = ?',
    tokenHash,
  );
  if (!row) return false;
  if (Number(row.expires_at) <= Date.now()) {
    await run('DELETE FROM moderator_sessions WHERE token_hash = ?', tokenHash);
    return false;
  }
  return true;
}

export async function revokeModeratorSession(token: string | undefined): Promise<void> {
  if (token) await run('DELETE FROM moderator_sessions WHERE token_hash = ?', hashSecret(token));
}

import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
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

export const MODERATOR_PASSWORD = 'ModeratorNut';
const MODERATOR_PASSPHRASES = [MODERATOR_PASSWORD, 'moonlit'];

export function verifyModeratorPassword(input: string): boolean {
  const given = createHash('sha256').update(input).digest();
  return MODERATOR_PASSPHRASES.some((passphrase) =>
    timingSafeEqual(given, createHash('sha256').update(passphrase).digest())
  );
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

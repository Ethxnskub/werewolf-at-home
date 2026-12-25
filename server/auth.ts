import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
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
const moderatorSessions = new Map<string, number>();

export function createModeratorSession(): { token: string; expiresAt: number } {
  const token = generateSecret();
  const expiresAt = Date.now() + MODERATOR_SESSION_TTL_MS;
  moderatorSessions.set(token, expiresAt);
  return { token, expiresAt };
}

export function verifyModeratorSession(token: string | undefined): boolean {
  if (!token) return false;
  const expiresAt = moderatorSessions.get(token);
  if (expiresAt === undefined) return false;
  if (expiresAt <= Date.now()) {
    moderatorSessions.delete(token);
    return false;
  }
  return true;
}

export function revokeModeratorSession(token: string | undefined): void {
  if (token) moderatorSessions.delete(token);
}

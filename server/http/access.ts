import type { Request, RequestHandler } from 'express';
import { ROOM_CODE_LENGTH } from '../../shared/constants.js';
import { verifyModeratorSession, verifySecret } from '../auth.js';
import type { Language } from '../game/types.js';
import { readName } from '../names.js';
import type { SocketAuth } from '../realtime.js';
import { getRoomByCode, loadRoomSnapshot, wasSeatLost, type RoomRecord, type RoomSnapshot } from '../store.js';
import { fail, route } from './errors.js';

export function roomCode(req: Request): string {
  return req.params.code!.replace(/\D/g, '').slice(0, ROOM_CODE_LENGTH);
}

export async function findRoom(req: Request): Promise<RoomRecord> {
  return (await getRoomByCode(roomCode(req))) ?? fail(404, 'not_found');
}

/** What was sent along. Nothing in it can be trusted to have the right type. */
export function readBody(req: Request): Record<string, unknown> {
  return (req.body ?? {}) as Record<string, unknown>;
}

/** The name and language someone joins, watches or returns with. */
export function readVisitor(req: Request): { name: string; language: Language } {
  const { name, language } = readBody(req);
  return { name: readName(name), language: language === 'th' ? 'th' : 'en' };
}

export function moderatorToken(req: Request): string | undefined {
  const bearer = /^bearer (.*)$/i.exec(req.header('authorization') ?? '')?.[1];
  return req.header('x-moderator-session')?.trim() || bearer?.trim() || undefined;
}

export const requireModerator: RequestHandler = (req, res, next) =>
  route(async () => {
    if (!(await verifyModeratorSession(moderatorToken(req)))) fail(403, 'forbidden');
    next();
  })(req, res, next);

export interface RoomAccess {
  auth: SocketAuth;
  snapshot: RoomSnapshot;
}

/** Loads the room and finds out who is asking, in one trip to the database. */
export async function requireRoomAccess(req: Request): Promise<RoomAccess> {
  const code = roomCode(req) || fail(400, 'room_code_required');
  const session = moderatorToken(req);
  const snapshot = await loadRoomSnapshot(code, session);
  if (!snapshot || snapshot.room.expiresAt <= Date.now()) return fail(404, 'not_found');
  const as = (who: Pick<SocketAuth, 'role' | 'playerId' | 'spectatorId'>): RoomAccess => ({
    auth: { roomId: snapshot.room.id, code: snapshot.room.code, ...who },
    snapshot,
  });

  if (session) {
    if ((snapshot.sessionExpiresAt ?? 0) > Date.now()) return as({ role: 'moderator' });
    // Also clears the session away once it has expired.
    await verifyModeratorSession(session);
    return fail(401, 'unauthorized');
  }
  const playerToken = req.header('x-player-token')?.trim();
  const token = playerToken || req.header('x-spectator-token')?.trim() || fail(401, 'unauthorized');
  const player = snapshot.players.find((entry) => verifySecret(token, entry.tokenHash));
  if (playerToken) {
    if (player) return as({ role: 'player', playerId: player.id });
    return fail(403, 'player_removed', { lost: await wasSeatLost(snapshot.room.id, playerToken) });
  }
  const spectator = snapshot.spectators.find((entry) => verifySecret(token, entry.tokenHash));
  if (spectator) return as({ role: 'spectator', spectatorId: spectator.id });
  // The moderator added this watcher to the next game: same token, now a player.
  return player ? fail(403, 'spectator_promoted', { playerId: player.id }) : fail(403, 'spectator_removed');
}

import type { Server, Socket } from 'socket.io';
import type { GameState, VoteResult } from './game/types.js';
import {
  deleteRoom,
  getRoomById,
  listPlayers,
  loadGameForRoom,
  saveGameState,
  setPlayerConnected,
  type RoomRecord,
} from './store.js';
import { broadcastRoom, emitSafe, readSocketAuth, roomChannel, type SocketAuth } from './realtime.js';

export type AckFn = (payload: Record<string, unknown>) => void;

export interface HandlerArgs {
  data: Record<string, unknown>;
  ack: AckFn | undefined;
}

export function parseArgs(rawPayload: unknown, rawAck: unknown): HandlerArgs {
  let ack: AckFn | undefined;
  let payload: unknown = rawPayload;
  if (typeof rawAck === 'function') {
    ack = rawAck as AckFn;
  }
  if (typeof rawPayload === 'function') {
    ack = rawPayload as AckFn;
    payload = undefined;
  }
  const data =
    payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : {};
  return { data, ack };
}

export function reply(ack: AckFn | undefined, payload: Record<string, unknown>): void {
  if (!ack) return;
  try {
    ack(payload);
  } catch {
    // Ignore client ack failures.
  }
}

export function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === 'string');
}

export async function requireAuth(
  socket: Socket,
  ack: AckFn | undefined,
): Promise<{ auth: SocketAuth; room: RoomRecord } | null> {
  const auth = readSocketAuth(socket);
  if (!auth) {
    reply(ack, { ok: false, error: 'Not authenticated.' });
    return null;
  }
  const room = await getRoomById(auth.roomId);
  if (!room) {
    reply(ack, { ok: false, error: 'Room not found.' });
    return null;
  }
  return { auth, room };
}

export function requireModerator(auth: SocketAuth, ack: AckFn | undefined): boolean {
  if (auth.role !== 'moderator') {
    reply(ack, { ok: false, error: 'Only the moderator can do that.' });
    return false;
  }
  return true;
}

export function requirePlayer(auth: SocketAuth, ack: AckFn | undefined): string | null {
  if (auth.role !== 'player' || !auth.playerId) {
    reply(ack, { ok: false, error: 'Only a player can do that.' });
    return null;
  }
  return auth.playerId;
}

export async function requireState(roomId: string, ack: AckFn | undefined): Promise<GameState | null> {
  const state = await loadGameForRoom(roomId);
  if (!state) {
    reply(ack, { ok: false, error: 'There is no active game.' });
    return null;
  }
  return state;
}

export async function commitState(io: Server, state: GameState): Promise<void> {
  state.updatedAt = Date.now();
  await saveGameState(state);
  await broadcastRoom(io, state.roomId);
}

export function aliveIds(state: GameState): Set<string> {
  return new Set(state.players.filter((player) => player.alive).map((player) => player.id));
}

export function newlyDead(state: GameState, before: Set<string>): string[] {
  return state.players
    .filter((player) => before.has(player.id) && !player.alive)
    .map((player) => player.id);
}

export function emitGameEndedIfNeeded(io: Server, state: GameState): void {
  if (state.phase !== 'ENDED') return;
  emitSafe(io, state.roomId, 'game.ended', {
    winner: state.winner,
    winners: [...state.winners],
  });
}

export function emitNightPromptIfNeeded(io: Server, state: GameState): void {
  if (state.phase !== 'NIGHT') return;
  emitSafe(io, state.roomId, 'night.prompt', {
    phase: 'NIGHT',
    round: state.round,
  });
}

export function emitVoteResult(io: Server, state: GameState, result: VoteResult): void {
  emitSafe(io, state.roomId, 'vote.result', { ...result, result });
}

export function emitPlayerDied(io: Server, state: GameState, playerIds: string[]): void {
  if (playerIds.length === 0) return;
  emitSafe(io, state.roomId, 'player.died', { playerIds });
}

const MODERATOR_GRACE_MS = Number(process.env.MODERATOR_GRACE_MS ?? 15 * 1000);
const moderatorGraceTimers = new Map<string, NodeJS.Timeout>();

function hasModeratorSocket(io: Server, roomId: string): boolean {
  for (const other of io.sockets.sockets.values()) {
    if (!other.connected) continue;
    const auth = readSocketAuth(other);
    if (auth && auth.role === 'moderator' && auth.roomId === roomId) return true;
  }
  return false;
}

export function cancelModeratorGrace(roomId: string): void {
  const timer = moderatorGraceTimers.get(roomId);
  if (timer) {
    clearTimeout(timer);
    moderatorGraceTimers.delete(roomId);
  }
}

export async function closeRoomForLeave(
  io: Server,
  roomId: string,
  reason = 'moderator_left',
): Promise<void> {
  cancelModeratorGrace(roomId);
  const room = await getRoomById(roomId);
  emitSafe(io, roomId, 'room.closed', { reason, code: room?.code ?? null });
  if (room) await deleteRoom(roomId);
  for (const other of io.sockets.sockets.values()) {
    const auth = readSocketAuth(other);
    if (auth && auth.roomId === roomId) other.leave(roomChannel(roomId));
  }
}

export async function scheduleModeratorGrace(io: Server, roomId: string): Promise<void> {
  if (hasModeratorSocket(io, roomId)) return;
  cancelModeratorGrace(roomId);
  if (!(await getRoomById(roomId))) return;
  const timer = setTimeout(() => {
    moderatorGraceTimers.delete(roomId);
    void (async () => {
      try {
        if (hasModeratorSocket(io, roomId)) return;
        if (!(await getRoomById(roomId))) return;
        await closeRoomForLeave(io, roomId);
      } catch {
        // Ignore grace cleanup failures.
      }
    })();
  }, MODERATOR_GRACE_MS);
  timer.unref?.();
  moderatorGraceTimers.set(roomId, timer);
}

export async function markPlayerOnline(auth: SocketAuth): Promise<boolean> {
  if (auth.role !== 'player' || !auth.playerId) return false;
  const record = (await listPlayers(auth.roomId)).find((entry) => entry.id === auth.playerId);
  if (!record || record.connected) return false;
  await setPlayerConnected(auth.playerId, true);
  return true;
}

import type { Server } from 'socket.io';
import { tickGame } from './game/engine.js';
import type { GameState } from './game/types.js';
import { broadcastRoom, closeRoomSockets } from './realtime.js';
import { listActiveGames, loadGameForRoom, pruneExpiredRooms, saveGameState, StaleGameError } from './store.js';

const TICK_MS = 1000;
const PRUNE_MS = 10 * 60 * 1000;

/**
 * Moves a loaded game on if one of its timers has run out. Returns 'stale' when
 * another request did so first, which leaves `state` unusable.
 */
export async function tickState(io: Server, state: GameState): Promise<'idle' | 'moved' | 'stale'> {
  if (!tickGame(state)) return 'idle';
  try {
    await saveGameState(state);
  } catch (error) {
    // Another request saved first; the next tick works from its result.
    if (error instanceof StaleGameError) return 'stale';
    throw error;
  }
  await broadcastRoom(io, state.roomId);
  return 'moved';
}

/** Repeats a job in the background. One that fails is tried again the next time. */
function every(ms: number, job: () => Promise<void>): void {
  setInterval(() => void job().catch(() => undefined), ms).unref();
}

/** For a server that keeps running. Without one, each request moves its own game on. */
export function startTimers(io: Server): void {
  every(TICK_MS, async () => {
    for (const { roomId } of await listActiveGames()) {
      const state = await loadGameForRoom(roomId);
      if (state) await tickState(io, state);
    }
  });
  every(PRUNE_MS, async () => {
    for (const roomId of await pruneExpiredRooms()) closeRoomSockets(io, roomId, { reason: 'expired' });
  });
}

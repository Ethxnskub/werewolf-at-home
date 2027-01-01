import type { Server, Socket } from 'socket.io';
import { tickGame } from './game/engine.js';
import type { GameState } from './game/types.js';
import {
  listActiveGameStates,
  loadGameForRoom,
  pruneExpiredRooms,
  saveGameState,
  StaleGameError,
} from './store.js';
import {
  authenticateSocket,
  broadcastRoom,
  emitSafe,
  sendStateSync,
  type AuthCredentials,
} from './realtime.js';
import {
  emitGameEndedIfNeeded,
  emitNightPromptIfNeeded,
  emitVoteResult,
  markPlayerOnline,
  parseArgs,
  reply,
  type AckFn,
} from './socketSupport.js';
import { registerChatHandlers } from './handlers/chatHandlers.js';
import { registerDayHandlers } from './handlers/dayHandlers.js';
import { registerGameHandlers } from './handlers/gameHandlers.js';
import { registerLobbyHandlers } from './handlers/lobbyHandlers.js';
import { registerNightHandlers } from './handlers/nightHandlers.js';
import { registerSessionHandlers } from './handlers/sessionHandlers.js';
import { registerVoiceHandlers } from './handlers/voiceHandlers.js';
import type { HandleFn } from './handlers/context.js';

type HandlerFn = (data: Record<string, unknown>, ack: AckFn | undefined) => void | Promise<void>;

function collectHandlers(io: Server, socket: Socket): Map<string, HandlerFn> {
  const handlers = new Map<string, HandlerFn>();
  const handle: HandleFn = (event, handler) => {
    handlers.set(event, handler);
  };
  const context = { io, socket, handle };
  registerSessionHandlers(context);
  registerLobbyHandlers(context);
  registerGameHandlers(context);
  registerNightHandlers(context);
  registerDayHandlers(context);
  registerVoiceHandlers(context);
  registerChatHandlers(context);
  return handlers;
}

const CONFLICT_RETRY_MS = 10_000;

/**
 * Runs an action again on the latest game when someone else saved first.
 * Handlers save before they emit or reply, so a lost attempt has no effect.
 */
async function runHandler(
  handler: HandlerFn,
  data: Record<string, unknown>,
  ack: AckFn | undefined,
): Promise<void> {
  const deadline = Date.now() + CONFLICT_RETRY_MS;
  for (;;) {
    try {
      await handler(data, ack);
      return;
    } catch (error) {
      if (!(error instanceof StaleGameError) || Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 + Math.random() * 130));
    }
  }
}

export function createActionDispatcher(
  io: Server,
  socket: Socket,
): (event: string, payload: Record<string, unknown>) => Promise<Record<string, unknown>> {
  const handlers = collectHandlers(io, socket);
  return async (event, payload) => {
    const handler = handlers.get(event);
    if (!handler) return { ok: false, error: 'Unknown action.' };
    let result: Record<string, unknown> = { ok: false, error: 'No reply.' };
    const ack: AckFn = (response) => {
      result = response;
    };
    try {
      await runHandler(handler, payload, ack);
    } catch (error) {
      result = {
        ok: false,
        error: error instanceof Error ? error.message : 'Unexpected server error.',
      };
    }
    return result;
  };
}

export async function tickRoom(io: Server, roomId: string): Promise<void> {
  const state = await loadGameForRoom(roomId);
  if (state) await tickState(io, state);
}

/**
 * Moves a loaded game on if one of its timers has run out. Returns 'stale' when
 * another request did so first, which leaves `state` unusable.
 */
export async function tickState(io: Server, state: GameState): Promise<'idle' | 'moved' | 'stale'> {
  const wasVoting = state.phase === 'VOTING';
  const hadOpenNomination = state.day?.nomination?.status === 'nominated';
  if (!tickGame(state)) return 'idle';
  try {
    await saveGameState(state);
  } catch (error) {
    // Another request saved first; the next tick works from its result.
    if (error instanceof StaleGameError) return 'stale';
    throw error;
  }
  await broadcastRoom(io, state.roomId);
  if (wasVoting && state.phase !== 'VOTING') {
    const result = state.day?.lastVoteResult ?? null;
    if (result) emitVoteResult(io, state, result);
  }
  if (hadOpenNomination && !state.day?.nomination) {
    emitSafe(io, state.roomId, 'nomination.expired', {});
  }
  emitGameEndedIfNeeded(io, state);
  emitNightPromptIfNeeded(io, state);
  return 'moved';
}

export function registerSocketHandlers(io: Server): void {
  const tickTimer = setInterval(() => {
    void (async () => {
      try {
        for (const entry of await listActiveGameStates()) {
          await tickRoom(io, entry.roomId);
        }
      } catch {
        // Keep the ticker alive on unexpected errors.
      }
    })();
  }, 1000);
  tickTimer.unref?.();

  const pruneTimer = setInterval(() => {
    void (async () => {
      try {
        for (const roomId of await pruneExpiredRooms()) {
          emitSafe(io, roomId, 'room.closed', { reason: 'expired' });
        }
      } catch {
        // Ignore cleanup errors.
      }
    })();
  }, 10 * 60 * 1000);
  pruneTimer.unref?.();

  io.on('connection', (socket: Socket) => {
    void (async () => {
      const handshakeAuth = (socket.handshake.auth ?? {}) as AuthCredentials;
      const result = await authenticateSocket(socket, handshakeAuth);
      if (result.ok) {
        const changed = await markPlayerOnline(result.auth);
        await sendStateSync(socket);
        if (changed) await broadcastRoom(io, result.auth.roomId, socket.id);
      } else {
        socket.emit('auth.error', { error: result.error });
      }
    })();

    const handlers = collectHandlers(io, socket);
    for (const [event, handler] of handlers) {
      socket.on(event, async (rawPayload?: unknown, rawAck?: unknown) => {
        const { data, ack } = parseArgs(rawPayload, rawAck);
        try {
          await runHandler(handler, data, ack);
        } catch (error) {
          reply(ack, {
            ok: false,
            error: error instanceof Error ? error.message : 'Unexpected server error.',
          });
        }
      });
    }
  });
}

import type { Server, Socket } from 'socket.io';
import { tickGame } from './game/engine.js';
import {
  listActiveGameStates,
  pruneExpiredRooms,
  saveGameState,
} from './store.js';
import {
  authenticateSocket,
  broadcastRoom,
  emitSafe,
  sendStateSync,
  type AuthCredentials,
} from './realtime.js';
import {
  cancelModeratorGrace,
  emitGameEndedIfNeeded,
  emitNightPromptIfNeeded,
  emitVoteResult,
  markPlayerOnline,
  parseArgs,
  reply,
  type AckFn,
} from './socketSupport.js';
import { registerDayHandlers } from './handlers/dayHandlers.js';
import { registerGameHandlers } from './handlers/gameHandlers.js';
import { registerLobbyHandlers } from './handlers/lobbyHandlers.js';
import { registerNightHandlers } from './handlers/nightHandlers.js';
import { registerSessionHandlers } from './handlers/sessionHandlers.js';

export function registerSocketHandlers(io: Server): void {
  const tickTimer = setInterval(() => {
    try {
      for (const entry of listActiveGameStates()) {
        const state = entry.state;
        const wasVoting = state.phase === 'VOTING';
        const hadOpenNomination = state.day?.nomination?.status === 'nominated';
        if (!tickGame(state)) continue;
        saveGameState(state);
        broadcastRoom(io, entry.roomId);
        if (wasVoting && state.phase !== 'VOTING') {
          const result = state.day?.lastVoteResult ?? null;
          if (result) emitVoteResult(io, state, result);
        }
        if (hadOpenNomination && !state.day?.nomination) {
          emitSafe(io, entry.roomId, 'nomination.expired', {});
        }
        emitGameEndedIfNeeded(io, state);
        emitNightPromptIfNeeded(io, state);
      }
    } catch {
      // Keep the ticker alive on unexpected errors.
    }
  }, 1000);
  tickTimer.unref?.();

  const pruneTimer = setInterval(() => {
    try {
      for (const roomId of pruneExpiredRooms()) {
        cancelModeratorGrace(roomId);
        emitSafe(io, roomId, 'room.closed', { reason: 'expired' });
      }
    } catch {
      // Ignore cleanup errors.
    }
  }, 10 * 60 * 1000);
  pruneTimer.unref?.();

  io.on('connection', (socket: Socket) => {
    const handshakeAuth = (socket.handshake.auth ?? {}) as AuthCredentials;
    const result = authenticateSocket(socket, handshakeAuth);
    if (result.ok) {
      if (result.auth.role === 'moderator') cancelModeratorGrace(result.auth.roomId);
      const changed = markPlayerOnline(result.auth);
      sendStateSync(socket);
      if (changed) broadcastRoom(io, result.auth.roomId, socket.id);
    } else {
      socket.emit('auth.error', { error: result.error });
    }

    const handle = (
      event: string,
      handler: (data: Record<string, unknown>, ack: AckFn | undefined) => void | Promise<void>,
    ): void => {
      socket.on(event, async (rawPayload?: unknown, rawAck?: unknown) => {
        const { data, ack } = parseArgs(rawPayload, rawAck);
        try {
          await handler(data, ack);
        } catch (error) {
          reply(ack, {
            ok: false,
            error: error instanceof Error ? error.message : 'Unexpected server error.',
          });
        }
      });
    };

    registerSessionHandlers({ io, socket, handle });
    registerLobbyHandlers({ io, socket, handle });
    registerGameHandlers({ io, socket, handle });
    registerNightHandlers({ io, socket, handle });
    registerDayHandlers({ io, socket, handle });

  });
}



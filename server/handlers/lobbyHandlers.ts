import {
  approveReconnectRequest,
  denyReconnectRequest,
  getPlayerById,
  getReconnectRequest,
  loadGameForRoom,
  removePlayer,
  reorderPlayers,
  updateRoomSettings,
} from '../store.js';
import { broadcastLobbyUpdated, broadcastRoom, readSocketAuth, roomChannel } from '../realtime.js';
import {
  asString,
  asStringArray,
  closeRoomForLeave,
  commitState,
  emitGameEndedIfNeeded,
  reply,
  requireAuth,
  requireModerator,
} from '../socketSupport.js';
import { overrideKickPlayer } from '../game/engine.js';
import type { HandlerContext } from './context.js';

export function registerLobbyHandlers({ io, socket, handle }: HandlerContext): void {
  handle('settings.update', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    if (ctx.room.status !== 'LOBBY') {
      reply(ack, { ok: false, error: 'Settings can only be changed in the lobby.' });
      return;
    }
    const existingState = loadGameForRoom(ctx.room.id);
    if (existingState && existingState.phase !== 'LOBBY') {
      reply(ack, { ok: false, error: 'Settings can only be changed in the lobby.' });
      return;
    }
    const patch: { revealOnDeath?: boolean; amuletOn?: boolean } = {};
    if (typeof data.revealOnDeath === 'boolean') patch.revealOnDeath = data.revealOnDeath;
    if (typeof data.amuletOn === 'boolean') patch.amuletOn = data.amuletOn;
    const updated = updateRoomSettings(ctx.room.id, patch);
    if (!updated) {
      reply(ack, { ok: false, error: 'Room not found.' });
      return;
    }
    broadcastRoom(io, ctx.room.id);
    broadcastLobbyUpdated(io, ctx.room.id);
    reply(ack, {
      ok: true,
      settings: { revealOnDeath: updated.revealOnDeath, amuletOn: updated.amuletOn },
    });
  });

  handle('lobby.reorder', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    if (ctx.room.status !== 'LOBBY') {
      reply(ack, { ok: false, error: 'Players can only be reordered in the lobby.' });
      return;
    }
    const playerIds = asStringArray(data.playerIds);
    if (!playerIds) {
      reply(ack, { ok: false, error: 'Invalid player order.' });
      return;
    }
    const reordered = reorderPlayers(ctx.room.id, playerIds);
    if (!reordered) {
      reply(ack, { ok: false, error: 'Invalid player order.' });
      return;
    }
    broadcastRoom(io, ctx.room.id);
    reply(ack, { ok: true });
  });

  handle('room.leave', (_data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    closeRoomForLeave(io, ctx.room.id);
    socket.leave(roomChannel(ctx.room.id));
    reply(ack, { ok: true });
  });

  handle('player.kick', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const playerId = asString(data.playerId);
    if (!playerId) {
      reply(ack, { ok: false, error: 'A player is required.' });
      return;
    }
    const target = getPlayerById(playerId);
    if (!target || target.roomId !== ctx.room.id) {
      reply(ack, { ok: false, error: 'Player not found.' });
      return;
    }
    const name = target.name;
    const state = loadGameForRoom(ctx.room.id);
    if (state) {
      const result = overrideKickPlayer(state, playerId);
      if (result.ok) {
        commitState(io, state);
        emitGameEndedIfNeeded(io, state);
      }
    }
    removePlayer(playerId, ctx.room.id);
    for (const other of io.sockets.sockets.values()) {
      const otherAuth = readSocketAuth(other);
      if (
        !otherAuth ||
        otherAuth.roomId !== ctx.room.id ||
        otherAuth.role !== 'player' ||
        otherAuth.playerId !== playerId
      ) {
        continue;
      }
      other.emit('player.kicked', { playerId, name });
      other.leave(roomChannel(ctx.room.id));
      other.disconnect(true);
    }
    broadcastRoom(io, ctx.room.id);
    broadcastLobbyUpdated(io, ctx.room.id);
    reply(ack, { ok: true, playerId });
  });

  handle('reconnect.decide', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const requestId = asString(data.requestId);
    if (!requestId) {
      reply(ack, { ok: false, error: 'A request id is required.' });
      return;
    }
    const existing = getReconnectRequest(ctx.room.id, requestId);
    if (!existing) {
      reply(ack, { ok: false, error: 'Reconnect request not found.' });
      return;
    }
    if (existing.status !== 'pending') {
      reply(ack, { ok: false, error: 'This request has already been decided.' });
      return;
    }
    const approve = data.approve === true;
    if (approve) {
      const approved = approveReconnectRequest(requestId);
      if (!approved) {
        reply(ack, { ok: false, error: 'Reconnect request not found.' });
        return;
      }
    } else {
      const denied = denyReconnectRequest(requestId);
      if (!denied) {
        reply(ack, { ok: false, error: 'Reconnect request not found.' });
        return;
      }
    }
    broadcastRoom(io, ctx.room.id);
    reply(ack, { ok: true });
  });
}

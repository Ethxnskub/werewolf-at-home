import { parseTimers } from '../../shared/timers.js';
import {
  approveReconnectRequest,
  denyReconnectRequest,
  getPlayerById,
  getReconnectRequest,
  loadGameForRoom,
  removePlayer,
  reorderPlayers,
  setSpectatorAccess,
  updateRoomSettings,
  type RoomSettingsPatch,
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
  handle('settings.update', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const patch: RoomSettingsPatch = { timers: parseTimers(data.timers) };
    const timersOnly = data.revealOnDeath === undefined && data.amuletOn === undefined;
    const phase = (await loadGameForRoom(ctx.room.id))?.phase ?? 'LOBBY';
    // Timers can also be changed after a game, for the next one.
    if (phase !== 'LOBBY' && !(phase === 'ENDED' && timersOnly)) {
      reply(ack, { ok: false, error: 'Settings can only be changed between games.' });
      return;
    }
    if (typeof data.revealOnDeath === 'boolean') patch.revealOnDeath = data.revealOnDeath;
    if (typeof data.amuletOn === 'boolean') patch.amuletOn = data.amuletOn;
    const updated = await updateRoomSettings(ctx.room.id, patch);
    if (!updated) {
      reply(ack, { ok: false, error: 'Room not found.' });
      return;
    }
    await broadcastRoom(io, ctx.room.id);
    await broadcastLobbyUpdated(io, ctx.room.id);
    reply(ack, {
      ok: true,
      settings: { revealOnDeath: updated.revealOnDeath, amuletOn: updated.amuletOn, timers: updated.timers },
    });
  });

  handle('lobby.reorder', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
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
    const reordered = await reorderPlayers(ctx.room.id, playerIds);
    if (!reordered) {
      reply(ack, { ok: false, error: 'Invalid player order.' });
      return;
    }
    await broadcastRoom(io, ctx.room.id);
    reply(ack, { ok: true });
  });

  handle('room.leave', async (_data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    await closeRoomForLeave(io, ctx.room.id);
    socket.leave(roomChannel(ctx.room.id));
    reply(ack, { ok: true });
  });

  handle('player.kick', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const playerId = asString(data.playerId);
    if (!playerId) {
      reply(ack, { ok: false, error: 'A player is required.' });
      return;
    }
    const target = await getPlayerById(playerId);
    if (!target || target.roomId !== ctx.room.id) {
      reply(ack, { ok: false, error: 'Player not found.' });
      return;
    }
    const name = target.name;
    const state = await loadGameForRoom(ctx.room.id);
    if (state) {
      const result = overrideKickPlayer(state, playerId);
      if (result.ok) {
        await commitState(io, state);
        emitGameEndedIfNeeded(io, state);
      }
    }
    await removePlayer(playerId, ctx.room.id);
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
    await broadcastRoom(io, ctx.room.id);
    await broadcastLobbyUpdated(io, ctx.room.id);
    reply(ack, { ok: true, playerId });
  });

  handle('spectator.decide', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const spectatorId = asString(data.spectatorId);
    const access = data.approve === true ? 'approved' : 'denied';
    if (!spectatorId || !(await setSpectatorAccess(ctx.room.id, spectatorId, access))) {
      reply(ack, { ok: false, error: 'Spectator not found.' });
      return;
    }
    await broadcastRoom(io, ctx.room.id);
    reply(ack, { ok: true });
  });

  handle('reconnect.decide', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const requestId = asString(data.requestId);
    if (!requestId) {
      reply(ack, { ok: false, error: 'A request id is required.' });
      return;
    }
    const existing = await getReconnectRequest(ctx.room.id, requestId);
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
      const approved = await approveReconnectRequest(requestId);
      if (!approved) {
        reply(ack, { ok: false, error: 'Reconnect request not found.' });
        return;
      }
    } else {
      const denied = await denyReconnectRequest(requestId);
      if (!denied) {
        reply(ack, { ok: false, error: 'Reconnect request not found.' });
        return;
      }
    }
    await broadcastRoom(io, ctx.room.id);
    reply(ack, { ok: true });
  });
}

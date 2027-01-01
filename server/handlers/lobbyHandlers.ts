import { parseTimers } from '../../shared/timers.js';
import { overrideKickPlayer } from '../game/engine.js';
import { freeName, readName } from '../names.js';
import { broadcastRoom, closeRoom, roomChannel, socketsInRoom } from '../realtime.js';
import {
  approveReconnectRequest,
  denyReconnectRequest,
  getPlayerById,
  getReconnectRequest,
  listPlayers,
  listSpectators,
  loadGameForRoom,
  NoSeatError,
  removePlayer,
  renamePlayer,
  renameSender,
  reorderPlayers,
  seatInLobby,
  setSpectatorAccess,
  updateRoomSettings,
  type RoomSettingsPatch,
} from '../store.js';
import { asString, asStringArray, commitState, reject, type HandlerContext } from './context.js';

export function registerLobbyHandlers({ io, socket, moderator, player }: HandlerContext): void {
  player('player.rename', async ({ room, playerId, data }) => {
    const name = readName(data.name) || reject('Write a name first.');
    if (room.status !== 'LOBBY') reject('Names can only be changed in the lobby.');
    if (!(await renamePlayer(room.id, playerId, name))) reject('Someone here already has that name.');
    await renameSender(room.id, playerId, name);
    await broadcastRoom(io, room.id);
  });

  moderator('settings.update', async ({ room, data }) => {
    const patch: RoomSettingsPatch = { timers: parseTimers(data.timers) };
    const timersOnly = data.revealOnDeath === undefined && data.amuletOn === undefined;
    const phase = (await loadGameForRoom(room.id))?.phase ?? 'LOBBY';
    // Timers can also be changed after a game, for the next one.
    if (phase !== 'LOBBY' && !(phase === 'ENDED' && timersOnly)) reject('Settings can only be changed between games.');
    if (typeof data.revealOnDeath === 'boolean') patch.revealOnDeath = data.revealOnDeath;
    if (typeof data.amuletOn === 'boolean') patch.amuletOn = data.amuletOn;
    const { revealOnDeath, amuletOn, timers } = (await updateRoomSettings(room.id, patch)) ?? reject('Room not found.');
    await broadcastRoom(io, room.id);
    return { ok: true, settings: { revealOnDeath, amuletOn, timers } };
  });

  moderator('lobby.reorder', async ({ room, data }) => {
    if (room.status !== 'LOBBY') reject('Players can only be reordered in the lobby.');
    const playerIds = asStringArray(data.playerIds);
    if (!playerIds || !(await reorderPlayers(room.id, playerIds))) reject('Invalid player order.');
    await broadcastRoom(io, room.id);
  });

  moderator('spectator.seat', async ({ room, data }) => {
    if (room.status !== 'LOBBY') reject('Players can only be added in the lobby.');
    const spectator = (await listSpectators(room.id)).find(({ id }) => id === data.spectatorId) ?? reject('Spectator not found.');
    const taken = new Set((await listPlayers(room.id)).map(({ name }) => name.toLowerCase()));
    await seatInLobby(spectator, freeName(spectator.name, taken)).catch((error: unknown) => {
      if (error instanceof NoSeatError) reject('There is no free seat.');
      throw error;
    });
    await broadcastRoom(io, room.id);
  });

  moderator('room.leave', async ({ room }) => {
    await closeRoom(io, room);
    socket.leave(roomChannel(room.id));
  });

  moderator('player.kick', async ({ room, data }) => {
    const playerId = asString(data.playerId) || reject('A player is required.');
    const target = await getPlayerById(playerId);
    if (target?.roomId !== room.id) return reject('Player not found.');
    const state = await loadGameForRoom(room.id);
    if (state && overrideKickPlayer(state, playerId).ok) await commitState(io, state);
    await removePlayer(playerId, room.id);
    for (const other of socketsInRoom(io, room.id, { playerId })) {
      other.emit('player.kicked', { playerId, name: target.name });
      other.leave(roomChannel(room.id));
      other.disconnect(true);
    }
    await broadcastRoom(io, room.id);
    return { ok: true, playerId };
  });

  moderator('spectator.decide', async ({ room, data }) => {
    const spectatorId = asString(data.spectatorId);
    const access = data.approve === true ? 'approved' : 'denied';
    if (!spectatorId || !(await setSpectatorAccess(room.id, spectatorId, access))) reject('Spectator not found.');
    await broadcastRoom(io, room.id);
  });

  moderator('reconnect.decide', async ({ room, data }) => {
    const requestId = asString(data.requestId) || reject('A request id is required.');
    const request = await getReconnectRequest(room.id, requestId);
    if (request && request.status !== 'pending') reject('This request has already been decided.');
    const decide = data.approve === true ? approveReconnectRequest : denyReconnectRequest;
    if (!request || !(await decide(requestId))) reject('Reconnect request not found.');
    await broadcastRoom(io, room.id);
  });
}

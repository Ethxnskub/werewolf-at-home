import type { Server, Socket } from 'socket.io';
import {
  getPlayerByToken,
  getRoomByCode,
  getRoomById,
  getSpectatorByToken,
  hasSnapshot,
  listPlayers,
  listReconnectRequests,
  listSnapshots,
  listSpectators,
  loadGameForRoom,
  type RoomRecord,
} from './store.js';
import { verifyModeratorSession } from './auth.js';
import {
  buildLobbyModeratorView,
  buildLobbyPlayerView,
  buildModeratorView,
  buildPlayerView,
  type ModeratorView,
  type PlayerView,
  type SpectatorView,
} from './views.js';
import { buildSpectatorView } from './views/spectator.js';

export interface SocketAuth {
  roomId: string;
  code: string;
  role: 'moderator' | 'player' | 'spectator';
  playerId?: string;
  spectatorId?: string;
}

export interface AuthCredentials {
  code?: unknown;
  moderatorSession?: unknown;
  playerToken?: unknown;
  spectatorToken?: unknown;
}

export type AuthResult =
  | { ok: true; auth: SocketAuth; room: RoomRecord }
  | { ok: false; error: string };

export function roomChannel(roomId: string): string {
  return `room:${roomId}`;
}

export function readSocketAuth(socket: Socket): SocketAuth | undefined {
  const data = socket.data as { auth?: SocketAuth } | undefined;
  return data?.auth;
}

function nonEmptyString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function authenticateSocket(
  socket: Socket,
  raw: AuthCredentials | undefined,
): AuthResult {
  const credentials = raw ?? {};
  const codeRaw =
    typeof credentials.code === 'number' ? String(credentials.code) : nonEmptyString(credentials.code);
  if (!codeRaw) return { ok: false, error: 'Room code is required.' };
  const room = getRoomByCode(codeRaw);
  if (!room) return { ok: false, error: 'Room not found.' };

  const moderatorSession = nonEmptyString(credentials.moderatorSession);
  const playerToken = nonEmptyString(credentials.playerToken);

  let auth: SocketAuth | undefined;
  if (moderatorSession) {
    if (!verifyModeratorSession(moderatorSession)) {
      return { ok: false, error: 'Invalid moderator session.' };
    }
    auth = { roomId: room.id, code: room.code, role: 'moderator' };
  } else if (playerToken) {
    const player = getPlayerByToken(room.id, playerToken);
    if (player) {
      auth = {
        roomId: room.id,
        code: room.code,
        role: 'player',
        playerId: player.id,
      };
    } else {
      return { ok: false, error: 'Invalid player token.' };
    }
  } else if (nonEmptyString(credentials.spectatorToken)) {
    const spectator = getSpectatorByToken(room.id, nonEmptyString(credentials.spectatorToken) as string);
    if (!spectator) return { ok: false, error: 'Invalid spectator token.' };
    auth = {
      roomId: room.id,
      code: room.code,
      role: 'spectator',
      spectatorId: spectator.id,
    };
  } else {
    return { ok: false, error: 'Authentication required.' };
  }

  const previous = readSocketAuth(socket);
  if (previous && previous.roomId !== room.id) {
    socket.leave(roomChannel(previous.roomId));
  }
  socket.join(roomChannel(room.id));
  socket.data.auth = auth;
  return { ok: true, auth, room };
}

function viewForAuth(
  auth: SocketAuth,
  room: RoomRecord,
  now: number,
): ModeratorView | PlayerView | SpectatorView | null {
  const records = listPlayers(room.id);
  const state = loadGameForRoom(room.id);
  if (auth.role === 'moderator') {
    const spectators = listSpectators(room.id);
    if (!state) {
      return buildLobbyModeratorView(room, records, listReconnectRequests(room.id), spectators);
    }
    return buildModeratorView(
      room,
      state,
      records,
      listReconnectRequests(room.id),
      hasSnapshot(state.id),
      now,
      listSnapshots(state.id),
      spectators,
    );
  }
  if (auth.role === 'spectator') {
    if (!state) return null;
    return buildSpectatorView(room, state, records, now);
  }
  if (!auth.playerId) return null;
  if (!state) {
    const player = records.find((entry) => entry.id === auth.playerId);
    return player ? buildLobbyPlayerView(room, player, records) : null;
  }
  return buildPlayerView(room, state, auth.playerId, records, now);
}

export function sendStateSync(socket: Socket): boolean {
  const auth = readSocketAuth(socket);
  if (!auth) return false;
  const room = getRoomById(auth.roomId);
  if (!room) return false;
  const view = viewForAuth(auth, room, Date.now());
  if (!view) return false;
  socket.emit('state.sync', { role: auth.role, view });
  return true;
}

export function broadcastRoom(
  io: Server,
  roomId: string,
  exceptSocketId?: string,
): void {
  const room = getRoomById(roomId);
  if (!room) return;
  const channel = roomChannel(roomId);
  const roomSockets = io.sockets.adapter.rooms.get(channel);
  if (!roomSockets || roomSockets.size === 0) return;
  const records = listPlayers(roomId);
  const state = loadGameForRoom(roomId);
  const requests = listReconnectRequests(roomId);
  const canUndo = state ? hasSnapshot(state.id) : false;
  const now = Date.now();
  let moderatorView: ModeratorView | null = null;
  let spectatorView: SpectatorView | null = null;
  let history: ReturnType<typeof listSnapshots> | null = null;
  const spectators = listSpectators(roomId);
  const playerViews = new Map<string, PlayerView | null>();

  for (const socketId of roomSockets) {
    if (socketId === exceptSocketId) continue;
    const socket = io.sockets.sockets.get(socketId);
    if (!socket) continue;
    const auth = readSocketAuth(socket);
    if (!auth || auth.roomId !== roomId) continue;
    if (auth.role === 'moderator') {
      if (!moderatorView) {
        if (state) {
          history ??= listSnapshots(state.id);
          moderatorView = buildModeratorView(room, state, records, requests, canUndo, now, history, spectators);
        } else {
          moderatorView = buildLobbyModeratorView(room, records, requests, spectators);
        }
      }
      socket.emit('state.sync', { role: 'moderator', view: moderatorView });
    } else if (auth.role === 'spectator') {
      if (!state) continue;
      if (!spectatorView) spectatorView = buildSpectatorView(room, state, records, now);
      socket.emit('state.sync', { role: 'spectator', view: spectatorView });
    } else {
      const playerId = auth.playerId;
      if (!playerId) continue;
      if (!playerViews.has(playerId)) {
        let view: PlayerView | null = null;
        if (state) {
          view = buildPlayerView(room, state, playerId, records, now);
        } else {
          const player = records.find((entry) => entry.id === playerId);
          view = player ? buildLobbyPlayerView(room, player, records) : null;
        }
        playerViews.set(playerId, view);
      }
      const view = playerViews.get(playerId);
      if (view) socket.emit('state.sync', { role: 'player', view });
    }
  }
}

export function broadcastLobbyUpdated(io: Server, roomId: string): void {
  const room = getRoomById(roomId);
  if (!room) return;
  const state = loadGameForRoom(roomId);
  const playerCount = listPlayers(roomId).length;
  io.to(roomChannel(roomId)).emit('lobby.updated', {
    phase: state?.phase ?? 'LOBBY',
    playerCount,
  });
}

export function emitSafe(
  io: Server,
  roomId: string,
  event: string,
  payload: Record<string, unknown>,
): void {
  io.to(roomChannel(roomId)).emit(event, payload);
}

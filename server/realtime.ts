import type { Server, Socket } from 'socket.io';
import {
  getPlayerByToken,
  getRoomByCode,
  getRoomById,
  getSpectatorByToken,
  hasSnapshot,
  listGhostMessages,
  listPlayers,
  listReconnectRequests,
  listSnapshots,
  listSpectators,
  loadGameForRoom,
  type RoomRecord,
  type RoomSnapshot,
} from './store.js';
import { ghostChatView } from './ghostChat.js';
import { voiceView } from './voice.js';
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

export async function authenticateSocket(
  socket: Socket,
  raw: AuthCredentials | undefined,
): Promise<AuthResult> {
  const credentials = raw ?? {};
  const codeRaw =
    typeof credentials.code === 'number' ? String(credentials.code) : nonEmptyString(credentials.code);
  if (!codeRaw) return { ok: false, error: 'Room code is required.' };
  const room = await getRoomByCode(codeRaw);
  if (!room) return { ok: false, error: 'Room not found.' };

  const moderatorSession = nonEmptyString(credentials.moderatorSession);
  const playerToken = nonEmptyString(credentials.playerToken);

  let auth: SocketAuth | undefined;
  if (moderatorSession) {
    if (!(await verifyModeratorSession(moderatorSession))) {
      return { ok: false, error: 'Invalid moderator session.' };
    }
    auth = { roomId: room.id, code: room.code, role: 'moderator' };
  } else if (playerToken) {
    const player = await getPlayerByToken(room.id, playerToken);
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
    const spectator = await getSpectatorByToken(room.id, nonEmptyString(credentials.spectatorToken) as string);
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

/** What a view is built from. A `RoomSnapshot` has all of it. */
export type RoomData = Pick<
  RoomSnapshot,
  'room' | 'players' | 'state' | 'spectators' | 'ghostMessages' | 'requests' | 'history'
>;

export async function viewForAuth(
  auth: SocketAuth,
  room: RoomRecord,
  now: number,
): Promise<ModeratorView | PlayerView | SpectatorView | null> {
  const moderator = auth.role === 'moderator';
  const [players, state, spectators, requests] = await Promise.all([
    listPlayers(room.id),
    loadGameForRoom(room.id),
    auth.role === 'player' ? [] : listSpectators(room.id),
    moderator ? listReconnectRequests(room.id) : [],
  ]);
  const [ghostMessages, history] = await Promise.all([
    state ? listGhostMessages(state.id) : [],
    state && moderator ? listSnapshots(state.id) : [],
  ]);
  return buildView(auth, { room, players, state, spectators, ghostMessages, requests, history }, now);
}

export function buildView(
  auth: SocketAuth,
  data: RoomData,
  now: number,
): ModeratorView | PlayerView | SpectatorView | null {
  const view = buildGameView(auth, data, now);
  if (!view) return null;
  const voice = voiceView(auth, data.room, data.state, data.players);
  return view.role === 'spectator'
    ? { ...view, voice }
    : { ...view, voice, ghostChat: ghostChatView(auth, data.state, data.ghostMessages) };
}

function buildGameView(
  auth: SocketAuth,
  { room, players: records, state, spectators, requests, history }: RoomData,
  now: number,
): ModeratorView | PlayerView | SpectatorView | null {
  if (auth.role === 'moderator') {
    if (!state) return buildLobbyModeratorView(room, records, requests, spectators);
    return buildModeratorView(room, state, records, requests, history.length > 0, now, history, spectators);
  }
  if (auth.role === 'spectator') {
    if (!state) return null;
    const spectator = spectators.find((entry) => entry.id === auth.spectatorId);
    return spectator ? buildSpectatorView(room, state, records, spectator.roleAccess, now) : null;
  }
  if (!auth.playerId) return null;
  if (!state) {
    const player = records.find((entry) => entry.id === auth.playerId);
    return player ? buildLobbyPlayerView(room, player, records) : null;
  }
  return buildPlayerView(room, state, auth.playerId, records, now);
}

export async function sendStateSync(socket: Socket): Promise<boolean> {
  const auth = readSocketAuth(socket);
  if (!auth) return false;
  const room = await getRoomById(auth.roomId);
  if (!room) return false;
  const view = await viewForAuth(auth, room, Date.now());
  if (!view) return false;
  socket.emit('state.sync', { role: auth.role, view });
  return true;
}

export async function broadcastRoom(
  io: Server,
  roomId: string,
  exceptSocketId?: string,
): Promise<void> {
  // Over HTTP nobody is listening here: each phone gets the change with its next update.
  const roomSockets = io.sockets.adapter.rooms.get(roomChannel(roomId));
  if (!roomSockets || roomSockets.size === 0) return;
  const room = await getRoomById(roomId);
  if (!room) return;
  const records = await listPlayers(roomId);
  const state = await loadGameForRoom(roomId);
  const requests = await listReconnectRequests(roomId);
  const canUndo = state ? await hasSnapshot(state.id) : false;
  const now = Date.now();
  let moderatorView: ModeratorView | null = null;
  let history: Awaited<ReturnType<typeof listSnapshots>> | null = null;
  const spectators = await listSpectators(roomId);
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
          history ??= await listSnapshots(state.id);
          moderatorView = buildModeratorView(room, state, records, requests, canUndo, now, history, spectators);
        } else {
          moderatorView = buildLobbyModeratorView(room, records, requests, spectators);
        }
      }
      socket.emit('state.sync', { role: 'moderator', view: moderatorView });
    } else if (auth.role === 'spectator') {
      if (!state) continue;
      const spectator = spectators.find((entry) => entry.id === auth.spectatorId);
      if (!spectator) continue;
      const view = buildSpectatorView(room, state, records, spectator.roleAccess, now);
      socket.emit('state.sync', { role: 'spectator', view });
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

export async function broadcastLobbyUpdated(io: Server, roomId: string): Promise<void> {
  const [room, state, players] = await Promise.all([getRoomById(roomId), loadGameForRoom(roomId), listPlayers(roomId)]);
  if (!room) return;
  io.to(roomChannel(roomId)).emit('lobby.updated', {
    phase: state?.phase ?? 'LOBBY',
    playerCount: players.length,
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

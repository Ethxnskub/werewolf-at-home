import type { Server, Socket } from 'socket.io';
import {
  chatIdOf,
  deleteRoom,
  getPlayerByToken,
  getRoomByCode,
  getRoomById,
  getSpectatorByToken,
  listChatMessages,
  listPlayers,
  listReconnectRequests,
  listSnapshots,
  listSpectators,
  loadGameForRoom,
  type RoomRecord,
  type RoomSnapshot,
} from './store.js';
import { chatView } from './chat.js';
import { closeVoice, voiceView } from './voice.js';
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
import { buildLobbySpectatorView, buildSpectatorView } from './views/spectator.js';

export interface SocketAuth {
  roomId: string;
  code: string;
  role: 'moderator' | 'player' | 'spectator';
  playerId?: string;
  spectatorId?: string;
}

export type AuthResult = { ok: true; auth: SocketAuth } | { ok: false; error: string };

export function roomChannel(roomId: string): string {
  return `room:${roomId}`;
}

export function readSocketAuth(socket: Socket): SocketAuth | undefined {
  return (socket.data as { auth?: SocketAuth } | undefined)?.auth;
}

/** Everyone connected to a room by socket, or only those who match `who`. */
export function socketsInRoom(io: Server, roomId: string, who: Partial<SocketAuth> = {}): Socket[] {
  return [...io.sockets.sockets.values()].filter((socket) => {
    const auth = readSocketAuth(socket);
    return auth?.roomId === roomId && (Object.keys(who) as Array<keyof SocketAuth>).every((key) => auth[key] === who[key]);
  });
}

/** Works out who is behind a socket and lets them into their room. */
export async function authenticateSocket(socket: Socket, credentials: Record<string, unknown> = {}): Promise<AuthResult> {
  const read = (key: string) => {
    const value = credentials[key];
    return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  };
  const code = read('code');
  if (!code) return { ok: false, error: 'Room code is required.' };
  const room = await getRoomByCode(code);
  if (!room) return { ok: false, error: 'Room not found.' };

  const inRoom = { roomId: room.id, code: room.code };
  let auth: SocketAuth;
  if (read('moderatorSession')) {
    if (!(await verifyModeratorSession(read('moderatorSession')))) return { ok: false, error: 'Invalid moderator session.' };
    auth = { ...inRoom, role: 'moderator' };
  } else if (read('playerToken')) {
    const player = await getPlayerByToken(room.id, read('playerToken'));
    if (!player) return { ok: false, error: 'Invalid player token.' };
    auth = { ...inRoom, role: 'player', playerId: player.id };
  } else if (read('spectatorToken')) {
    const spectator = await getSpectatorByToken(room.id, read('spectatorToken'));
    if (!spectator) return { ok: false, error: 'Invalid spectator token.' };
    auth = { ...inRoom, role: 'spectator', spectatorId: spectator.id };
  } else {
    return { ok: false, error: 'Authentication required.' };
  }

  const previous = readSocketAuth(socket);
  if (previous && previous.roomId !== room.id) socket.leave(roomChannel(previous.roomId));
  socket.join(roomChannel(room.id));
  socket.data.auth = auth;
  return { ok: true, auth };
}

/** What a view is built from. A `RoomSnapshot` has all of it. */
export type RoomData = Pick<
  RoomSnapshot,
  'room' | 'players' | 'state' | 'spectators' | 'chat' | 'requests' | 'history'
>;

type RoomView = ModeratorView | PlayerView | SpectatorView;

/** Reads table by table, for sockets. Requests over HTTP use `loadRoomSnapshot`. */
async function loadRoomData(room: RoomRecord): Promise<RoomData> {
  const [players, state, spectators, requests] = await Promise.all([
    listPlayers(room.id),
    loadGameForRoom(room.id),
    listSpectators(room.id),
    listReconnectRequests(room.id),
  ]);
  const secret = (channel: 'wolves' | 'dead') => (state ? listChatMessages(channel, chatIdOf(channel, room.id, state.id)) : []);
  const [everyone, wolves, dead, history] = await Promise.all([
    listChatMessages('all', room.id),
    secret('wolves'),
    secret('dead'),
    state ? listSnapshots(state.id) : [],
  ]);
  return { room, players, state, spectators, chat: { all: everyone, wolves, dead }, requests, history };
}

/** What one person may see of a room, or null if they have no place in it. */
export function buildView(auth: SocketAuth, data: RoomData, now: number): RoomView | null {
  const view = buildGameView(auth, data, now);
  if (!view) return null;
  const { roleAccess } = data.spectators.find(({ id }) => id === auth.spectatorId) ?? {};
  return {
    ...view,
    voice: voiceView(auth, data.room, data.state, data.players),
    chat: chatView(data.state, { ...auth, roleAccess }, data.chat, [...data.players, ...data.spectators]),
  };
}

function buildGameView(
  auth: SocketAuth,
  { room, players: records, state, spectators, requests, history }: RoomData,
  now: number,
): RoomView | null {
  if (auth.role === 'moderator') {
    if (!state) return buildLobbyModeratorView(room, records, requests, spectators);
    return buildModeratorView(room, state, records, requests, history.length > 0, now, history, spectators);
  }
  if (auth.role === 'spectator') {
    const spectator = spectators.find((entry) => entry.id === auth.spectatorId);
    if (!spectator) return null;
    return state
      ? buildSpectatorView(room, state, records, spectator.roleAccess, now)
      : buildLobbySpectatorView(room, records, spectator.roleAccess);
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
  const room = auth && (await getRoomById(auth.roomId));
  const view = room && buildView(auth, await loadRoomData(room), Date.now());
  if (!view) return false;
  socket.emit('state.sync', { role: auth.role, view });
  return true;
}

/** Shows everyone connected by socket how the room looks now. */
export async function broadcastRoom(io: Server, roomId: string, exceptSocketId?: string): Promise<void> {
  // Over HTTP nobody is listening here: each phone gets the change with its next update.
  const sockets = socketsInRoom(io, roomId).filter((socket) => socket.id !== exceptSocketId);
  const room = sockets.length > 0 ? await getRoomById(roomId) : undefined;
  if (!room) return;
  const data = await loadRoomData(room);
  const now = Date.now();
  for (const socket of sockets) {
    const auth = readSocketAuth(socket)!;
    const view = buildView(auth, data, now);
    if (view) socket.emit('state.sync', { role: auth.role, view });
  }
}

/** Tells someone that their seat is gone. Over HTTP they find out with their next update. */
export function showOut(io: Server, roomId: string, { id: playerId, name }: { id: string; name: string }): void {
  for (const socket of socketsInRoom(io, roomId, { playerId })) {
    socket.emit('player.kicked', { playerId, name });
    socket.leave(roomChannel(roomId));
    socket.disconnect(true);
  }
}

/** Tells everyone in a room that it is gone, and lets them out. */
export function closeRoomSockets(io: Server, roomId: string, why: { reason: string; code?: string }): void {
  io.to(roomChannel(roomId)).emit('room.closed', why);
  for (const socket of socketsInRoom(io, roomId)) socket.leave(roomChannel(roomId));
}

export async function closeRoom(io: Server, room: RoomRecord): Promise<void> {
  closeRoomSockets(io, room.id, { reason: 'moderator_left', code: room.code });
  await deleteRoom(room.id);
  await closeVoice(room);
}

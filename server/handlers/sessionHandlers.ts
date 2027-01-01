import { authenticateSocket, broadcastRoom, readSocketAuth, sendStateSync, socketsInRoom } from '../realtime.js';
import { markPlayerOnline } from '../presence.js';
import { setPlayerConnected, touchModerator } from '../store.js';
import { reject, type HandlerContext } from './context.js';

export function registerSessionHandlers({ io, socket, handle }: HandlerContext): void {
  handle('client.sync', async (data) => {
    const refuse = (error: string): never => {
      socket.emit('auth.error', { error });
      return reject(error);
    };
    const signingIn = typeof data.code === 'string' || typeof data.code === 'number';
    const result = signingIn ? await authenticateSocket(socket, data) : undefined;
    if (result?.ok === false) return refuse(result.error);
    const auth = readSocketAuth(socket) ?? refuse('Authentication required.');
    const cameBack = await markPlayerOnline(auth);
    if (!(await sendStateSync(socket))) reject('Room not found.');
    if (cameBack) await broadcastRoom(io, auth.roomId, socket.id);
    return { ok: true, role: auth.role };
  });

  const goOffline = async () => {
    const auth = readSocketAuth(socket);
    if (auth?.role === 'moderator') await touchModerator(auth.roomId);
    if (auth?.role !== 'player' || !auth.playerId) return;
    const others = socketsInRoom(io, auth.roomId, { playerId: auth.playerId });
    if (others.some((other) => other.id !== socket.id && other.connected)) return;
    await setPlayerConnected(auth.playerId, false);
    await broadcastRoom(io, auth.roomId);
  };
  // Nobody is left to tell when this fails.
  socket.on('disconnect', () => void goOffline().catch(() => undefined));
}

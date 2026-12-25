import {
  authenticateSocket,
  broadcastRoom,
  readSocketAuth,
  sendStateSync,
  type AuthCredentials,
  type SocketAuth,
} from '../realtime.js';
import {
  cancelModeratorGrace,
  markPlayerOnline,
  reply,
  scheduleModeratorGrace,
} from '../socketSupport.js';
import { setPlayerConnected } from '../store.js';
import type { HandlerContext } from './context.js';

export function registerSessionHandlers({ io, socket, handle }: HandlerContext): void {
  handle('client.sync', async (data, ack) => {
    let auth: SocketAuth | undefined;
    if (typeof data.code === 'string' || typeof data.code === 'number') {
      const result = await authenticateSocket(socket, data as AuthCredentials);
      if (!result.ok) {
        socket.emit('auth.error', { error: result.error });
        reply(ack, { ok: false, error: result.error });
        return;
      }
      auth = result.auth;
    } else {
      auth = readSocketAuth(socket);
      if (!auth) {
        socket.emit('auth.error', { error: 'Authentication required.' });
        reply(ack, { ok: false, error: 'Authentication required.' });
        return;
      }
    }
    if (auth.role === 'moderator') cancelModeratorGrace(auth.roomId);
    const changed = await markPlayerOnline(auth);
    const sent = await sendStateSync(socket);
    if (!sent) {
      reply(ack, { ok: false, error: 'Room not found.' });
      return;
    }
    if (changed) await broadcastRoom(io, auth.roomId, socket.id);
    reply(ack, { ok: true, role: auth.role });
  });

  socket.on('disconnect', () => {
    void (async () => {
      try {
        const auth = readSocketAuth(socket);
        if (auth && auth.role === 'moderator') {
          await scheduleModeratorGrace(io, auth.roomId);
          return;
        }
        if (!auth || auth.role !== 'player' || !auth.playerId) return;
        const playerId = auth.playerId;
        let stillConnected = false;
        for (const other of io.sockets.sockets.values()) {
          if (other.id === socket.id || !other.connected) continue;
          const otherAuth = readSocketAuth(other);
          if (
            otherAuth &&
            otherAuth.role === 'player' &&
            otherAuth.roomId === auth.roomId &&
            otherAuth.playerId === playerId
          ) {
            stillConnected = true;
            break;
          }
        }
        if (!stillConnected) {
          await setPlayerConnected(playerId, false);
          await broadcastRoom(io, auth.roomId);
        }
      } catch {
        // Ignore disconnect cleanup failures.
      }
    })();
  });
}

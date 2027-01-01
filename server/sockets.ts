import type { Server } from 'socket.io';
import { createActionDispatcher } from './handlers/index.js';
import type { ActionData } from './handlers/context.js';
import { markPlayerOnline } from './presence.js';
import { authenticateSocket, broadcastRoom, sendStateSync } from './realtime.js';
import { startTimers } from './ticker.js';

/** Serves browsers that stay connected. The app itself asks over HTTP, which also works on Vercel. */
export function registerSocketHandlers(io: Server): void {
  startTimers(io);
  io.on('connection', (socket) => {
    const greet = async () => {
      const result = await authenticateSocket(socket, socket.handshake.auth);
      if (!result.ok) {
        socket.emit('auth.error', { error: result.error });
        return;
      }
      const cameBack = await markPlayerOnline(result.auth);
      await sendStateSync(socket);
      if (cameBack) await broadcastRoom(io, result.auth.roomId, socket.id);
    };
    greet().catch((error: unknown) => console.error(error));

    const { events, dispatch } = createActionDispatcher(io, socket);
    for (const event of events) {
      socket.on(event, async (...args: unknown[]) => {
        // Both the data and the function to answer with may be left out.
        const answer = args.find((arg) => typeof arg === 'function');
        const data = args[0] && typeof args[0] === 'object' && !Array.isArray(args[0]) ? args[0] : {};
        const reply = await dispatch(event, data as ActionData);
        answer?.(reply);
      });
    }
  });
}

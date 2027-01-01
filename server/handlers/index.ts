import type { Server, Socket } from 'socket.io';
import { StaleGameError } from '../store.js';
import { registerChatHandlers } from './chatHandlers.js';
import { createHandlerContext, Rejected, type ActionData, type Handler, type Reply } from './context.js';
import { registerDayHandlers } from './dayHandlers.js';
import { registerGameHandlers } from './gameHandlers.js';
import { registerLobbyHandlers } from './lobbyHandlers.js';
import { registerNightHandlers } from './nightHandlers.js';
import { registerSessionHandlers } from './sessionHandlers.js';
import { registerVoiceHandlers } from './voiceHandlers.js';

const CONFLICT_RETRY_MS = 10_000;

/**
 * Runs an action again on the latest game when someone else saved first.
 * Handlers save before they tell anyone, so a lost attempt has no effect.
 */
async function runHandler(handler: Handler, data: ActionData): Promise<Reply> {
  const deadline = Date.now() + CONFLICT_RETRY_MS;
  for (;;) {
    try {
      return (await handler(data)) ?? { ok: true };
    } catch (error) {
      if (error instanceof Rejected) return { ok: false, error: error.message };
      if (!(error instanceof StaleGameError) || Date.now() > deadline) {
        // What broke is for the log, not for the players.
        console.error(error);
        return { ok: false, error: 'Something went wrong. Try again.' };
      }
      await new Promise((resolve) => setTimeout(resolve, 20 + Math.random() * 130));
    }
  }
}

export interface ActionDispatcher {
  events: string[];
  /** Runs an action for whoever is behind `socket`. Never throws. */
  dispatch: (event: string, data: ActionData) => Promise<Reply>;
}

export function createActionDispatcher(io: Server, socket: Socket): ActionDispatcher {
  const handlers = new Map<string, Handler>();
  const context = createHandlerContext(io, socket, (event, handler) => void handlers.set(event, handler));
  registerSessionHandlers(context);
  registerLobbyHandlers(context);
  registerGameHandlers(context);
  registerNightHandlers(context);
  registerDayHandlers(context);
  registerVoiceHandlers(context);
  registerChatHandlers(context);
  return {
    events: [...handlers.keys()],
    dispatch: async (event, data) => {
      const handler = handlers.get(event);
      return handler ? runHandler(handler, data) : { ok: false, error: 'Unknown action.' };
    },
  };
}

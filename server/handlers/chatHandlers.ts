import { GHOST_MESSAGE_LENGTH } from '../../shared/constants.js';
import { ghostChatAccess } from '../ghostChat.js';
import { addGhostMessage } from '../store.js';
import { asString, reply, requireAuth, requirePlayer, requireState } from '../socketSupport.js';
import type { HandlerContext } from './context.js';

export function registerChatHandlers({ socket, handle }: HandlerContext): void {
  handle('ghost.send', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    if (ghostChatAccess(state, playerId) !== 'open') {
      reply(ack, { ok: false, error: 'This chat is for eliminated players.' });
      return;
    }
    const text = (asString(data.text) ?? '').trim();
    if (!text || text.length > GHOST_MESSAGE_LENGTH) {
      reply(ack, { ok: false, error: `Write 1 to ${GHOST_MESSAGE_LENGTH} characters.` });
      return;
    }
    const sender = state.players.find((player) => player.id === playerId)!;
    if (!(await addGhostMessage(state, sender, text))) {
      reply(ack, { ok: false, error: 'Too many messages at once. Wait a few seconds.' });
      return;
    }
    reply(ack, { ok: true });
  });
}

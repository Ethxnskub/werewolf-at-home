import { GHOST_MESSAGE_LENGTH } from '../../shared/constants.js';
import { playerById } from '../game/helpers.js';
import { ghostChatAccess } from '../ghostChat.js';
import { addGhostMessage } from '../store.js';
import { asString, reject, type HandlerContext } from './context.js';

export function registerChatHandlers({ player }: HandlerContext): void {
  player('ghost.send', async ({ loadGame, playerId, data }) => {
    const state = await loadGame();
    const sender = playerById(state, playerId);
    if (!sender || ghostChatAccess(state, playerId) !== 'open') return reject('This chat is for eliminated players.');
    const text = (asString(data.text) ?? '').trim();
    if (!text || text.length > GHOST_MESSAGE_LENGTH) reject(`Write 1 to ${GHOST_MESSAGE_LENGTH} characters.`);
    if (!(await addGhostMessage(state, sender, text))) reject('Too many messages at once. Wait a few seconds.');
  });
}

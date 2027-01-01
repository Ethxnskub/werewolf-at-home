import { CHAT_MESSAGE_LENGTH, MODERATOR_ID } from '../../shared/constants.js';
import { ghostChatAccess, isLobbyOpen } from '../chat.js';
import { playerById } from '../game/helpers.js';
import type { SocketAuth } from '../realtime.js';
import { addChatMessage, getPlayerById, listSpectators, loadGameForRoom, type Chat } from '../store.js';
import { asString, reject, type HandlerContext } from './context.js';

interface Sender {
  id: string;
  name: string;
}

async function post(chat: Chat, sender: Sender, message: unknown): Promise<void> {
  const text = (asString(message) ?? '').trim();
  if (!text || text.length > CHAT_MESSAGE_LENGTH) reject(`Write 1 to ${CHAT_MESSAGE_LENGTH} characters.`);
  if (!(await addChatMessage(chat, sender, text))) reject('Too many messages at once. Wait a few seconds.');
}

async function whoIs({ role, roomId, playerId, spectatorId }: SocketAuth): Promise<Sender | undefined> {
  if (role === 'moderator') return { id: MODERATOR_ID, name: 'Moderator' };
  if (role === 'player') return playerId ? getPlayerById(playerId) : undefined;
  return (await listSpectators(roomId)).find(({ id }) => id === spectatorId);
}

export function registerChatHandlers({ member, player }: HandlerContext): void {
  member('lobby.send', async ({ auth, room, data }) => {
    if (!isLobbyOpen(await loadGameForRoom(room.id))) reject('The lobby chat is closed during a game.');
    const sender = (await whoIs(auth)) ?? reject('Not authenticated.');
    await post({ roomId: room.id, chatId: room.id }, sender, data.text);
  });

  player('ghost.send', async ({ loadGame, playerId, data }) => {
    const state = await loadGame();
    const sender = playerById(state, playerId);
    if (!sender || ghostChatAccess(state, playerId) !== 'open') return reject('This chat is for eliminated players.');
    await post({ roomId: state.roomId, chatId: state.id }, sender, data.text);
  });
}

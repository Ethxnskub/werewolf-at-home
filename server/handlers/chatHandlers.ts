import { CHAT_MESSAGE_LENGTH, MODERATOR_ID } from '../../shared/constants.js';
import type { ChatChannel, RoleAccess } from '../../shared/views.js';
import { chatAccess } from '../chat.js';
import type { SocketAuth } from '../realtime.js';
import { addChatMessage, chatIdOf, getPlayerById, listSpectators, loadGameForRoom } from '../store.js';
import { asString, reject, type HandlerContext } from './context.js';

interface Sender {
  id: string;
  name: string;
  roleAccess?: RoleAccess;
}

async function whoIs({ role, roomId, playerId, spectatorId }: SocketAuth): Promise<Sender | undefined> {
  if (role === 'moderator') return { id: MODERATOR_ID, name: 'Moderator' };
  if (role === 'player') return playerId ? getPlayerById(playerId) : undefined;
  return (await listSpectators(roomId)).find(({ id }) => id === spectatorId);
}

export function registerChatHandlers({ member }: HandlerContext): void {
  member('chat.send', async ({ auth, room, data }) => {
    const sender = (await whoIs(auth)) ?? reject('Not authenticated.');
    const state = await loadGameForRoom(room.id);
    const channel = data.channel as ChatChannel;
    const { write } = chatAccess(state, { ...auth, roleAccess: sender.roleAccess });
    if (!write.includes(channel)) reject('You cannot write to them right now.');
    const text = (asString(data.text) ?? '').trim();
    if (!text || text.length > CHAT_MESSAGE_LENGTH) reject(`Write 1 to ${CHAT_MESSAGE_LENGTH} characters.`);
    const chat = { roomId: room.id, chatId: chatIdOf(channel, room.id, state?.id) };
    if (!(await addChatMessage(chat, sender, text))) reject('Too many messages at once. Wait a few seconds.');
  });
}

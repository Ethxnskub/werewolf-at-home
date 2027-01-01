import { broadcastRoom } from '../realtime.js';
import { setPlayerVoiceMuted, setRoomVoice } from '../store.js';
import { closeVoice, voiceConfigured } from '../voice.js';
import { asString, reject, type HandlerContext } from './context.js';

export function registerVoiceHandlers({ io, moderator }: HandlerContext): void {
  moderator('voice.toggle', async ({ room, data }) => {
    if (!voiceConfigured()) reject('Voice chat is not set up on this server.');
    const on = data.on === true;
    await setRoomVoice(room.id, on);
    if (!on) await closeVoice(room);
    await broadcastRoom(io, room.id);
  });

  moderator('voice.mute', async ({ room, data }) => {
    const playerId = asString(data.playerId);
    if (!playerId || !(await setPlayerVoiceMuted(room.id, playerId, data.muted === true))) reject('Player not found.');
    await broadcastRoom(io, room.id);
  });
}

import { getRoomById, setPlayerVoiceMuted, setRoomVoice } from '../store.js';
import { asString, reply, requireAuth, requireModerator } from '../socketSupport.js';
import { broadcastRoom } from '../realtime.js';
import { closeVoice, voiceConfigured } from '../voice.js';
import type { HandlerContext } from './context.js';

export function registerVoiceHandlers({ io, socket, handle }: HandlerContext): void {
  handle('voice.toggle', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    if (!voiceConfigured()) {
      reply(ack, { ok: false, error: 'Voice chat is not set up on this server.' });
      return;
    }
    const on = data.on === true;
    await setRoomVoice(ctx.room.id, on);
    if (!on) await closeVoice(ctx.room);
    await broadcastRoom(io, ctx.room.id);
    reply(ack, { ok: true });
  });

  handle('voice.mute', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const playerId = asString(data.playerId);
    const known = playerId ? await setPlayerVoiceMuted(ctx.room.id, playerId, data.muted === true) : false;
    if (!known || !(await getRoomById(ctx.room.id))) {
      reply(ack, { ok: false, error: 'Player not found.' });
      return;
    }
    await broadcastRoom(io, ctx.room.id);
    reply(ack, { ok: true });
  });
}

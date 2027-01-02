import type { Server } from 'socket.io';
import { socketsInRoom, type SocketAuth } from './realtime.js';
import {
  getPlayerById,
  markStalePlayersOffline,
  setPlayerConnected,
  touchModerator,
  touchPlayerPresence,
  touchSpectator,
  type RoomSnapshot,
} from './store.js';

const MODERATOR_GRACE_MS = Number(process.env.MODERATOR_GRACE_MS ?? 15 * 1000);
const PLAYER_STALE_MS = Number(process.env.PLAYER_STALE_MS ?? 15 * 1000);
/** Often enough that one missed update never makes someone look gone. */
const PRESENCE_WRITE_MS = Math.min(5000, PLAYER_STALE_MS / 3, MODERATOR_GRACE_MS / 3);

/**
 * Notes that someone is here. Phones report in every second, but nobody counts as
 * gone for many seconds, so most of those reports need no write.
 */
export async function touchPresence(auth: SocketAuth, snapshot: RoomSnapshot): Promise<void> {
  const now = Date.now();
  const due = (seenAt: number) => now - seenAt >= PRESENCE_WRITE_MS;
  if (auth.role === 'moderator') {
    if (due(snapshot.moderatorSeenAt)) await touchModerator(auth.roomId);
    const cutoff = now - PLAYER_STALE_MS;
    const gone = snapshot.players.filter((player) => player.connected && player.lastSeenAt < cutoff);
    if (gone.length > 0) {
      await markStalePlayersOffline(auth.roomId, cutoff);
      for (const player of gone) player.connected = false;
    }
    return;
  }
  if (auth.role === 'spectator') {
    const spectator = snapshot.spectators.find((entry) => entry.id === auth.spectatorId);
    if (spectator && due(spectator.lastSeenAt)) await touchSpectator(spectator.id);
    return;
  }
  const player = snapshot.players.find((entry) => entry.id === auth.playerId);
  if (player && (!player.connected || due(player.lastSeenAt))) {
    await touchPlayerPresence(player.id);
    player.connected = true;
    player.lastSeenAt = now;
  }
}

/** Returns whether the player was away until now. */
export async function markPlayerOnline(auth: SocketAuth): Promise<boolean> {
  const player = auth.playerId ? await getPlayerById(auth.playerId) : undefined;
  if (!player || player.connected) return false;
  await setPlayerConnected(player.id, true);
  return true;
}

/**
 * An absent moderator never closes the room: a locked phone or a background tab
 * also stops polling. Rooms end only on `room.leave` or when they expire.
 */
export function isModeratorAway(io: Server, auth: SocketAuth, snapshot: RoomSnapshot): boolean {
  // A game that runs itself needs nobody at the console.
  if (auth.role === 'moderator' || snapshot.room.auto) return false;
  if (socketsInRoom(io, auth.roomId, { role: 'moderator' }).some((socket) => socket.connected)) return false;
  return Date.now() - snapshot.moderatorSeenAt > MODERATOR_GRACE_MS;
}

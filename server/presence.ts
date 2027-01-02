import type { Server } from 'socket.io';
import { awayUntil, HIDDEN_WAIT_MS } from './away.js';
import { socketsInRoom, type SocketAuth } from './realtime.js';
import {
  getPlayerById,
  loseSeat,
  markStalePlayersOffline,
  setAwaySince,
  setPlayerConnected,
  touchModerator,
  touchPlayerPresence,
  touchSpectator,
  type PageState,
  type PlayerRecord,
  type RoomSnapshot,
} from './store.js';

const MODERATOR_GRACE_MS = Number(process.env.MODERATOR_GRACE_MS ?? 15 * 1000);
const PLAYER_STALE_MS = Number(process.env.PLAYER_STALE_MS ?? 15 * 1000);
/** Phones report in at their own pace, so those that fall silent at once were not last heard at once. */
const SAME_MOMENT_MS = 30 * 1000;
/** Often enough that one missed update never makes someone look gone. */
const PRESENCE_WRITE_MS = Math.min(5000, PLAYER_STALE_MS / 3, MODERATOR_GRACE_MS / 3);

/** Whether the others are waiting for this seat. The dead, and everyone after the end, may put their phone away. */
function isNeeded({ state }: RoomSnapshot, playerId: string): boolean {
  if (!state || state.phase === 'LOBBY') return true;
  if (state.phase === 'ENDED' || state.day?.paused) return false;
  return state.pendingHunterShot?.hunterId === playerId || Boolean(state.players.find(({ id }) => id === playerId)?.alive);
}

/**
 * Whose phones went quiet together, without a word, and with at least half of the table. That is
 * the Wi-Fi and not the players, so their time does not run until the others are back.
 */
function cutOffTogether(snapshot: RoomSnapshot, away: PlayerRecord[], now: number): Set<PlayerRecord> {
  const atTable = snapshot.players.filter(({ id }) => isNeeded(snapshot, id)).length;
  const silent = away.filter(({ page, lastSeenAt }) => page === 'open' && now - lastSeenAt < HIDDEN_WAIT_MS);
  return new Set(
    silent.filter(({ lastSeenAt }) => {
      const together = silent.filter((other) => Math.abs(other.lastSeenAt - lastSeenAt) <= SAME_MOMENT_MS).length;
      return together >= 2 && together >= atTable / 2;
    }),
  );
}

/** Marks whoever has gone quiet, and empties the seats that have waited long enough. */
async function watchSeats(snapshot: RoomSnapshot, nobodyWasLooking: boolean): Promise<void> {
  const now = Date.now();
  const cutoff = now - PLAYER_STALE_MS;
  const gone = snapshot.players.filter((player) => player.connected && player.lastSeenAt < cutoff);
  if (gone.length > 0) await markStalePlayersOffline(snapshot.room.id, cutoff);
  for (const player of gone) player.connected = false;

  const away = snapshot.players.filter(({ connected }) => !connected);
  const cutOff = cutOffTogether(snapshot, away.filter(({ id }) => isNeeded(snapshot, id)), now);
  const needed = away.filter((player) => isNeeded(snapshot, player.id) && !cutOff.has(player));
  // When the whole table had put its phones away, the first one back must not throw out the rest.
  const starting = needed.filter(({ awaySince }) => nobodyWasLooking || awaySince === 0);
  const stopping = away.filter((player) => player.awaySince !== 0 && !needed.includes(player));
  for (const [players, since] of [[starting, now], [stopping, 0]] as const) {
    if (players.length > 0) await setAwaySince(players.map(({ id }) => id), since);
    for (const player of players) player.awaySince = since;
  }

  for (const player of needed.filter((entry) => awayUntil(entry, snapshot.room)! <= now)) {
    if (await loseSeat(player)) snapshot.players = snapshot.players.filter((entry) => entry !== player);
  }
}

/**
 * Notes that someone is here, and who is not. Phones report in every second, but nobody
 * counts as gone for many seconds, so most of those reports need no write.
 */
export async function touchPresence(auth: SocketAuth, snapshot: RoomSnapshot, page: PageState = 'open'): Promise<void> {
  const { players, spectators, moderatorSeenAt } = snapshot;
  const lastLook = Math.max(moderatorSeenAt, ...[...players, ...spectators].map(({ lastSeenAt }) => lastSeenAt));
  await touch(auth, snapshot, page);
  if (page !== 'closed') await watchSeats(snapshot, Date.now() - lastLook > PLAYER_STALE_MS);
}

async function touch(auth: SocketAuth, snapshot: RoomSnapshot, page: PageState): Promise<void> {
  const now = Date.now();
  const due = (seenAt: number) => now - seenAt >= PRESENCE_WRITE_MS;
  if (auth.role === 'moderator') {
    if (due(snapshot.moderatorSeenAt)) await touchModerator(auth.roomId);
    return;
  }
  if (auth.role === 'spectator') {
    const spectator = snapshot.spectators.find((entry) => entry.id === auth.spectatorId);
    if (spectator && due(spectator.lastSeenAt)) await touchSpectator(spectator.id);
    return;
  }
  const player = snapshot.players.find((entry) => entry.id === auth.playerId);
  if (player && (!player.connected || player.page !== page || due(player.lastSeenAt))) {
    await touchPlayerPresence(player.id, page);
    Object.assign(player, { connected: true, lastSeenAt: now, awaySince: 0, page });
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

import { fullName } from '../shared/accounts.js';
import { createHash } from 'node:crypto';
import type { VoiceSilence, VoiceView } from '../shared/views.js';
import type { SocketAuth } from './realtime.js';
import type { GameState } from './game/types.js';
import { isAutomatic, isBanished, isSilenced } from './game/helpers.js';
import {
  claimVoicePolicy,
  getRoomById,
  listPlayers,
  listSpectators,
  loadGameForRoom,
  type PlayerRecord,
  type RoomRecord,
} from './store.js';

// Sound runs through LiveKit; this server only decides who may talk. Everyone
// joins muted, and LiveKit is told to open or close each microphone when the
// game moves on, so a player cannot unmute themselves from the page.

const HOST_IDENTITY = 'host';
const RETRY_MS = 10_000;
const REQUEST_TIMEOUT_S = 4;

interface VoiceConfig {
  url: string;
  key: string;
  secret: string;
}

function voiceConfig(): VoiceConfig | null {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  return url && key && secret ? { url, key, secret } : null;
}

export function voiceConfigured(): boolean {
  return voiceConfig() !== null;
}

/** Why someone may not talk right now, or null when they may. */
export function voiceSilence(
  role: SocketAuth['role'],
  state: GameState | undefined,
  record?: Pick<PlayerRecord, 'id' | 'voiceMuted'>,
): VoiceSilence | null {
  if (role === 'moderator') return state && isAutomatic(state) ? 'playing' : null;
  const open = !state || state.phase === 'LOBBY' || state.phase === 'ENDED';
  if (role === 'spectator') return open ? null : 'spectator';
  if (!record || record.voiceMuted) return 'muted';
  if (open) return null;
  const player = state.players.find((entry) => entry.id === record.id);
  if (!player?.alive) return 'dead';
  if (state.phase === 'DEALING') return null;
  if (state.phase !== 'DAY' && state.phase !== 'VOTING') return isAutomatic(state) ? 'quiet' : 'night';
  if (isSilenced(state, player)) return 'silenced';
  return isBanished(state, player) ? 'away' : null;
}

export function voiceView(
  auth: SocketAuth,
  room: RoomRecord,
  state: GameState | undefined,
  records: PlayerRecord[],
): VoiceView | null {
  if (!voiceConfigured()) return null;
  const record = records.find((entry) => entry.id === auth.playerId);
  return { on: room.voiceOn, silence: voiceSilence(auth.role, state, record) };
}

function identityOf(auth: SocketAuth): string {
  return auth.playerId ?? auth.spectatorId ?? HOST_IDENTITY;
}

function voiceRoomName(room: RoomRecord): string {
  return `moonlit-${room.id}`;
}

async function service(config: VoiceConfig) {
  const { RoomServiceClient } = await import('livekit-server-sdk');
  return new RoomServiceClient(config.url.replace(/^ws/, 'http'), config.key, config.secret, {
    requestTimeout: REQUEST_TIMEOUT_S,
  });
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && ((error as { code?: string }).code === 'not_found' || /not found|does not exist/i.test(error.message));
}

async function ignoreMissing(work: Promise<unknown>): Promise<void> {
  try {
    await work;
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

interface VoicePolicy {
  /** Everyone who may be in the voice room, and whether they may talk. */
  people: Map<string, boolean>;
  key: string;
}

async function loadPolicy(room: RoomRecord): Promise<VoicePolicy> {
  const [state, records, spectators] = await Promise.all([
    loadGameForRoom(room.id),
    listPlayers(room.id),
    listSpectators(room.id),
  ]);
  const people = new Map<string, boolean>([[HOST_IDENTITY, voiceSilence('moderator', state) === null]]);
  for (const record of records) people.set(record.id, voiceSilence('player', state, record) === null);
  for (const spectator of spectators) people.set(spectator.id, voiceSilence('spectator', state) === null);
  const key = createHash('sha256')
    .update(JSON.stringify([...people].sort(([a], [b]) => (a < b ? -1 : 1))))
    .digest('hex');
  return { people, key };
}

async function setTalking(
  client: Awaited<ReturnType<typeof service>>,
  roomName: string,
  identity: string,
  canPublish: boolean,
): Promise<void> {
  const { TrackSource } = await import('livekit-server-sdk');
  await ignoreMissing(
    client.updateParticipant(roomName, identity, {
      permission: {
        canPublish,
        canSubscribe: true,
        canPublishData: false,
        canPublishSources: [TrackSource.MICROPHONE],
      },
    }),
  );
}

async function applyPolicy(config: VoiceConfig, room: RoomRecord, policy: VoicePolicy): Promise<void> {
  const client = await service(config);
  const roomName = voiceRoomName(room);
  const present = await client.listParticipants(roomName).catch((error: unknown) => {
    if (isMissing(error)) return [];
    throw error;
  });
  await Promise.all(
    present.map((participant) => {
      const talk = policy.people.get(participant.identity);
      if (talk === undefined) return ignoreMissing(client.removeParticipant(roomName, participant.identity));
      if (Boolean(participant.permission?.canPublish) === talk) return undefined;
      return setTalking(client, roomName, participant.identity, talk);
    }),
  );
}

/**
 * Brings LiveKit in line with the game. Cheap when nothing changed, and only
 * one request applies a given change. A voice outage never blocks the game.
 */
export async function syncVoice(roomId: string): Promise<void> {
  const config = voiceConfig();
  if (!config) return;
  let applied: string | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const room = await getRoomById(roomId);
    if (!room?.voiceOn) return;
    const failedAt = room.voiceApplied.startsWith('failed:') ? Number(room.voiceApplied.slice(7)) : 0;
    if (Date.now() - failedAt < RETRY_MS) return;
    const policy = await loadPolicy(room);
    // Someone applied a newer policy while this one was being written: write it again on top.
    const overtaken = applied !== null && room.voiceApplied !== applied;
    if (!overtaken) {
      if (room.voiceApplied === policy.key) return;
      if (!(await claimVoicePolicy(roomId, room.voiceApplied, policy.key))) return;
    }
    try {
      await applyPolicy(config, room, policy);
    } catch (error) {
      console.error('Voice sync failed', error);
      await claimVoicePolicy(roomId, policy.key, `failed:${Date.now()}`);
      return;
    }
    applied = policy.key;
  }
}

/** A ticket into the voice room. It never allows talking: `openMicrophone` does. */
export async function createVoiceTicket(
  auth: SocketAuth,
  room: RoomRecord,
): Promise<{ url: string; token: string } | null> {
  const config = voiceConfig();
  if (!config) return null;
  const identity = identityOf(auth);
  const people = [...(await listPlayers(room.id)), ...(await listSpectators(room.id))];
  const { AccessToken } = await import('livekit-server-sdk');
  const ticket = new AccessToken(config.key, config.secret, {
    identity,
    name: fullName(people.find((person) => person.id === identity) ?? { name: '' }),
    ttl: '10m',
  });
  ticket.addGrant({
    roomJoin: true,
    room: voiceRoomName(room),
    canPublish: false,
    canSubscribe: true,
    canPublishData: false,
  });
  return { url: config.url, token: await ticket.toJwt() };
}

/** Sets a newly connected person's microphone to what the game allows right now. */
export async function openMicrophone(auth: SocketAuth, room: RoomRecord): Promise<void> {
  const config = voiceConfig();
  if (!config) return;
  const client = await service(config);
  const identity = identityOf(auth);
  let allowed = (await loadPolicy(room)).people.get(identity) ?? false;
  for (;;) {
    await setTalking(client, voiceRoomName(room), identity, allowed);
    const latest = (await loadPolicy(room)).people.get(identity) ?? false;
    if (latest === allowed) return;
    allowed = latest;
  }
}

/** Disconnects everyone, so an unused voice room does not use up minutes. */
export async function closeVoice(room: RoomRecord): Promise<void> {
  const config = voiceConfig();
  if (!config || !room.voiceOn) return;
  try {
    await ignoreMissing((await service(config)).deleteRoom(voiceRoomName(room)));
  } catch (error) {
    console.error('Closing the voice room failed', error);
  }
}

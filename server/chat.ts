import type { ChatChannel, ChatClosed, ChatMessageView, ChatView, RoleAccess } from '../shared/views.js';
import { canSpeakToday, isAutomatic, isSilenced, isWolf, playerById } from './game/helpers.js';
import type { GameState } from './game/types.js';
import type { SocketAuth } from './realtime.js';

// One chat with three circles. What someone may read and write is decided here and
// nowhere else; a view only ever holds messages that its reader may see.

/** The latest messages of each circle. */
export type ChatMessages = Record<ChatChannel, ChatMessageView[]>;

const EVERYTHING: ChatChannel[] = ['all', 'wolves', 'dead'];
/** The merged list stays short enough to read on a phone. */
const SHOWN_MESSAGES = 80;

export interface ChatAccess {
  read: ChatChannel[];
  write: ChatChannel[];
  /** Why this person cannot write to everyone, or null when they can. */
  closed: ChatClosed | null;
}

export interface ChatGuest extends Pick<SocketAuth, 'role' | 'playerId'> {
  /** Whether the moderator lets a watcher see every role. */
  roleAccess?: RoleAccess;
}

/**
 * Whether an eliminated player may know everything by now. The Ghost writes letters to
 * the living and a dying Hunter still picks a target, so neither may hear what the
 * others who are out know.
 */
export function outAccess(state: GameState, playerId: string | undefined): 'open' | 'letters' | 'shot' | null {
  const player = playerById(state, playerId);
  if (!player || player.alive) return null;
  if (state.phase === 'ENDED') return 'open';
  if (player.role === 'ghost') return 'letters';
  return state.pendingHunterShot?.hunterId === player.id ? 'shot' : 'open';
}

export function chatAccess(state: GameState | undefined, { role, playerId, roleAccess }: ChatGuest): ChatAccess {
  // They have a seat of their own to read and write from.
  if (role === 'moderator' && state && isAutomatic(state)) return { read: ['all'], write: [], closed: 'playing' };
  if (role === 'moderator') return { read: state ? EVERYTHING : ['all'], write: ['all'], closed: null };
  // Before and after a game everyone talks to everyone. What was said in secret stays with those who could read it.
  const between = !state || state.phase === 'LOBBY' || state.phase === 'ENDED';
  const meanwhile = (access: ChatAccess): ChatAccess => (between ? { read: access.read, write: ['all'], closed: null } : access);
  if (!state) return { read: ['all'], write: ['all'], closed: null };

  if (role === 'spectator') {
    // Until they are let in, a watcher could be a player on a second phone.
    return meanwhile(
      roleAccess === 'approved'
        ? { read: EVERYTHING, write: ['dead'], closed: 'watching' }
        : { read: ['all'], write: [], closed: 'watching' },
    );
  }

  const player = playerById(state, playerId);
  if (!player) return { read: ['all'], write: between ? ['all'] : [], closed: between ? null : 'watching' };
  const out = outAccess(state, player.id);
  if (out === 'open') return meanwhile({ read: EVERYTHING, write: ['dead'], closed: 'out' });
  if (out) return { read: ['all'], write: [], closed: out };

  // The pack meets once its cards have been seen, and then talks day and night.
  const pack: ChatChannel[] = isWolf(player.role) && state.phase !== 'DEALING' ? ['wolves'] : [];
  const byDay = state.phase === 'DAY' || state.phase === 'VOTING';
  const closed = !byDay ? 'night' : canSpeakToday(state, player) ? null : isSilenced(state, player) ? 'silenced' : 'away';
  return meanwhile({ read: ['all', ...pack], write: [...pack, ...(closed ? [] : (['all'] as const))], closed });
}

/** `people` are all who have a place in the room. Whoever has left is known by their nickname alone. */
export function chatView(
  state: GameState | undefined,
  guest: ChatGuest,
  messages: ChatMessages,
  people: ReadonlyArray<{ id: string; username: string | null }>,
): ChatView {
  const usernames = new Map(people.map(({ id, username }) => [id, username]));
  const access = chatAccess(state, guest);
  const merged = access.read.flatMap((channel) => messages[channel]).sort((a, b) => a.at - b.at);
  return { ...access, messages: merged.slice(-SHOWN_MESSAGES).map((message) => ({ ...message, username: usernames.get(message.senderId) ?? null })) };
}

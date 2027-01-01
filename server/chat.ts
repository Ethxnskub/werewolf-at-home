import type { ChatMessageView, GhostChatView, LobbyChatView } from '../shared/views.js';
import type { GameState } from './game/types.js';
import type { SocketAuth } from './realtime.js';

/** Everyone in the room may talk here, except while a game is being played. */
export function isLobbyOpen(state: GameState | undefined): boolean {
  return !state || state.phase === 'LOBBY' || state.phase === 'ENDED';
}

export function lobbyChatView(state: GameState | undefined, messages: ChatMessageView[]): LobbyChatView | null {
  return isLobbyOpen(state) ? { messages } : null;
}

/**
 * Who may join the eliminated players' chat. Null means the chat is not for them.
 * The Ghost writes letters to the living and a dying Hunter still picks a target,
 * so neither may hear what the other eliminated players know.
 */
export function ghostChatAccess(state: GameState, playerId: string | undefined): 'open' | 'letters' | 'shot' | null {
  const player = state.players.find((entry) => entry.id === playerId);
  if (!player || player.alive) return null;
  if (state.phase === 'ENDED') return 'open';
  if (player.role === 'ghost') return 'letters';
  return state.pendingHunterShot?.hunterId === player.id ? 'shot' : 'open';
}

export function ghostChatView(
  auth: SocketAuth,
  state: GameState | undefined,
  messages: ChatMessageView[],
): GhostChatView | null {
  if (!state) return null;
  if (auth.role === 'moderator') {
    return state.players.every((player) => player.alive) ? null : { access: 'read', messages };
  }
  if (auth.role !== 'player') return null;
  const access = ghostChatAccess(state, auth.playerId);
  return access && { access, messages: access === 'open' ? messages : [] };
}

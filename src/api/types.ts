import type { ModeratorView, PlayerView, SpectatorView } from '../../shared/views';

export type * from '../../shared/views';

export type RoomView = ModeratorView | PlayerView | SpectatorView;

export interface CreateRoomResponse {
  code: string;
  expiresAt: number;
}

export interface ModeratorSessionResponse {
  ok: boolean;
  token: string;
  expiresAt: number;
}

export interface RoomStatus {
  code: string;
  phase: string;
  joinable: boolean;
  started: boolean;
  playerCount: number;
}

export interface JoinResponse {
  playerId: string;
  token: string;
  code: string;
  seatNo: number;
}

export interface SpectateResponse {
  spectatorId: string;
  token: string;
  code: string;
  name: string;
}

export interface ReconnectPollResponse {
  status: 'pending' | 'approved' | 'denied';
  playerId?: string;
  token?: string;
}

/** Who someone is in a room. Exactly one of the secrets is set. */
export interface SocketAuth {
  code: string;
  moderatorSession?: string;
  playerToken?: string;
  spectatorToken?: string;
}

/** A seat or a place to watch from, as a device remembers it. */
export interface StoredSession {
  /** A watcher's id for those who watch. */
  playerId: string;
  token: string;
}

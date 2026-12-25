import type { ModeratorView, PlayerView, SpectatorView } from '../shared/views';

export type * from '../shared/views';

export interface AckResult {
  ok: boolean;
  error?: string;
}

export interface CreateRoomResponse {
  roomCode?: string;
  code?: string;
  expiresAt?: number;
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

export interface StateSyncPayload {
  role: 'moderator' | 'player' | 'spectator';
  view: ModeratorView | PlayerView | SpectatorView;
}

export interface SocketAuth {
  code: string;
  moderatorSession?: string;
  playerToken?: string;
  spectatorToken?: string;
}

export interface StoredPlayerSession {
  playerId: string;
  token: string;
}

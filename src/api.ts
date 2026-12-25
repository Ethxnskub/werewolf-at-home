import { io, type Socket } from 'socket.io-client';
import { ROOM_CODE_LENGTH } from '../shared/constants';
import type {
  AckResult,
  CreateRoomResponse,
  GameSettings,
  JoinResponse,
  Language,
  ModeratorSessionResponse,
  Phase,
  ReconnectPollResponse,
  RoomStatus,
  SocketAuth,
  SpectateResponse,
  StoredPlayerSession,
} from './apiTypes';

export type * from './apiTypes';
export type { Language };

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) }
    });
  } catch {
    throw new ApiError(0, 'network');
  }
  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : res.status === 401 || res.status === 403
          ? 'unauthorized'
          : res.status === 404
            ? 'not_found'
            : 'request_failed';
    throw new ApiError(res.status, message);
  }
  return data as T;
}

export function verifyModeratorPassword(password: string): Promise<ModeratorSessionResponse> {
  return request<ModeratorSessionResponse>('/api/moderator/auth', {
    method: 'POST',
    body: JSON.stringify({ password })
  });
}

export function fetchModeratorSession(token: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>('/api/moderator/session', {
    headers: { 'x-moderator-session': token }
  });
}

export function createRoom(settings: GameSettings): Promise<CreateRoomResponse> {
  return request<CreateRoomResponse>('/api/rooms', {
    method: 'POST',
    headers: { 'x-moderator-session': storage.getModeratorToken() ?? '' },
    body: JSON.stringify(settings)
  });
}

export function checkRoom(code: string): Promise<RoomStatus> {
  return request<RoomStatus>(`/api/rooms/${encodeURIComponent(code)}`);
}

export function joinRoom(code: string, name: string, language: Language): Promise<JoinResponse> {
  return request<JoinResponse>(`/api/rooms/${encodeURIComponent(code)}/join`, {
    method: 'POST',
    body: JSON.stringify({ name, language })
  });
}

export function spectateRoom(code: string, name: string, language: Language): Promise<SpectateResponse> {
  return request<SpectateResponse>(`/api/rooms/${encodeURIComponent(code)}/spectate`, {
    method: 'POST',
    body: JSON.stringify({ name, language })
  });
}

export function createReconnectRequest(code: string, name: string, language: Language): Promise<{ requestId: string }> {
  return request<{ requestId: string }>(`/api/rooms/${encodeURIComponent(code)}/reconnect-requests`, {
    method: 'POST',
    body: JSON.stringify({ name, language })
  });
}

export function pollReconnectRequest(code: string, requestId: string): Promise<ReconnectPollResponse> {
  return request<ReconnectPollResponse>(
    `/api/rooms/${encodeURIComponent(code)}/reconnect-requests/${encodeURIComponent(requestId)}`
  );
}

/* ---------- socket helpers ---------- */

export function createRoomSocket(auth: SocketAuth): Socket {
  const socket = io({
    auth,
    autoConnect: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 600,
    reconnectionDelayMax: 5000
  });
  socket.on('connect', () => {
    socket.emit('client.sync', auth);
  });
  return socket;
}

export function emitAck<T extends AckResult = AckResult>(socket: Socket | null, event: string, payload: unknown = {}): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (!socket || !socket.connected) {
      reject(new Error('offline'));
      return;
    }
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      socket.off('disconnect', onDisconnect);
      fn();
    };
    const onDisconnect = () => finish(() => reject(new Error('disconnected')));
    const timer = window.setTimeout(
      () => finish(() => resolve({ ok: false, error: 'timeout' } as T)),
      8000
    );
    socket.once('disconnect', onDisconnect);
    socket.emit(event, payload, (response: unknown) => {
      finish(() => {
        if (response && typeof response === 'object') resolve(response as T);
        else resolve({ ok: true } as T);
      });
    });
  });
}

/* ---------- localStorage ---------- */

const LANG_KEY = 'moonlit.lang';
const HOST_PREFIX = 'moonlit.host.';
const PLAYER_PREFIX = 'moonlit.player.';
const SPECTATOR_PREFIX = 'moonlit.spectator.';
const MODERATOR_ACCESS_KEY = 'moonlit.moderator.access';

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

function listCodes(prefix: string): string[] {
  const codes: string[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(prefix)) codes.push(key.slice(prefix.length));
    }
  } catch {
    /* storage unavailable */
  }
  return codes;
}

export const storage = {
  getLang(): Language {
    return safeGet(LANG_KEY) === 'th' ? 'th' : 'en';
  },
  setLang(lang: Language): void {
    safeSet(LANG_KEY, lang);
  },
  getModeratorToken(): string | null {
    const token = safeGet(MODERATOR_ACCESS_KEY);
    if (!token || token === '1') return null;
    return token;
  },
  isModeratorUnlocked(): boolean {
    return this.getModeratorToken() !== null;
  },
  unlockModerator(token: string): void {
    safeSet(MODERATOR_ACCESS_KEY, token);
  },
  lockModerator(): void {
    safeRemove(MODERATOR_ACCESS_KEY);
  },
  saveHostRoom(code: string): void {
    safeSet(`${HOST_PREFIX}${code}`, '1');
  },
  markHostRoomEnded(code: string): void {
    safeSet(`${HOST_PREFIX}${code}`, 'ended');
  },
  isHostRoomEnded(code: string): boolean {
    return safeGet(`${HOST_PREFIX}${code}`) === 'ended';
  },
  clearHostRoom(code: string): void {
    safeRemove(`${HOST_PREFIX}${code}`);
  },
  getPlayerSession(code: string): StoredPlayerSession | null {
    const raw = safeGet(`${PLAYER_PREFIX}${code}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredPlayerSession>;
      if (typeof parsed.token === 'string' && typeof parsed.playerId === 'string') {
        return { playerId: parsed.playerId, token: parsed.token };
      }
    } catch {
      /* corrupted */
    }
    return null;
  },
  savePlayerSession(code: string, session: StoredPlayerSession): void {
    safeSet(`${PLAYER_PREFIX}${code}`, JSON.stringify(session));
  },
  clearPlayerSession(code: string): void {
    safeRemove(`${PLAYER_PREFIX}${code}`);
  },
  getSpectatorSession(code: string): StoredPlayerSession | null {
    const raw = safeGet(`${SPECTATOR_PREFIX}${code}`);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StoredPlayerSession>;
      if (typeof parsed.token === 'string' && typeof parsed.playerId === 'string') {
        return { playerId: parsed.playerId, token: parsed.token };
      }
    } catch {
      /* corrupted */
    }
    return null;
  },
  saveSpectatorSession(code: string, session: StoredPlayerSession): void {
    safeSet(`${SPECTATOR_PREFIX}${code}`, JSON.stringify(session));
  },
  clearSpectatorSession(code: string): void {
    safeRemove(`${SPECTATOR_PREFIX}${code}`);
  },
  listHostCodes(): string[] {
    return listCodes(HOST_PREFIX).filter((code) => Boolean(safeGet(`${HOST_PREFIX}${code}`)));
  },
  listPlayerCodes(): string[] {
    return listCodes(PLAYER_PREFIX).filter((code) => Boolean(storage.getPlayerSession(code)));
  }
};

/* ---------- small shared helpers ---------- */

export function normalizeCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function timerRemaining(
  day: { timerEndsAt?: number | null; remainingMs?: number; paused?: boolean; voteDeadline?: number | null } | null | undefined,
  phase: Phase,
  now: number
): number | null {
  if (!day) return null;
  const voting = phase === 'VOTING' && Boolean(day.voteDeadline);
  if (voting) {
    return Math.max(0, (day.voteDeadline as number) - now);
  }
  if (day.paused) {
    return Math.max(0, day.remainingMs ?? 0);
  }
  if (!day.timerEndsAt) return null;
  return Math.max(0, day.timerEndsAt - now);
}

export function playerName(
  players: Array<{ id: string; name: string }> | undefined,
  id: string | null | undefined
): string {
  if (!id) return '';
  return players?.find((p) => p.id === id)?.name ?? id;
}

export function errorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.message === 'network') return fallback;
    return err.message;
  }
  if (err instanceof Error) {
    if (err.message === 'timeout' || err.message === 'offline' || err.message === 'disconnected') return fallback;
    return err.message;
  }
  if (typeof err === 'string' && err) return err;
  return fallback;
}

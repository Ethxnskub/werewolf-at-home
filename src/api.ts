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
  StatsView,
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

/** Wins and past games across every game night. Needs a seat in the room, or a moderator session without one. */
export function fetchStats(auth: SocketAuth | null): Promise<StatsView> {
  return auth
    ? request<StatsView>(`/api/rooms/${encodeURIComponent(auth.code)}/stats`, { headers: transportHeaders(auth) })
    : request<StatsView>('/api/stats', { headers: { 'x-moderator-session': storage.getModeratorToken() ?? '' } });
}

/** Null goes back to the initials. */
export function saveAvatar(auth: SocketAuth, picture: string | null): Promise<{ avatar: string | null }> {
  return request<{ avatar: string | null }>(`/api/rooms/${encodeURIComponent(auth.code)}/avatar`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...transportHeaders(auth) },
    body: JSON.stringify({ picture })
  });
}

export function deletePastGame(id: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/stats/games/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'x-moderator-session': storage.getModeratorToken() ?? '' }
  });
}

/* ---------- room transport (HTTP polling + actions) ---------- */

type Listener = (payload: never) => void;

interface TransportEvent {
  event: string;
  payload: unknown;
}

interface StateResponse {
  role?: 'moderator' | 'player' | 'spectator';
  view?: unknown;
  /** Names the content of `view`. Sent back with the next update, which then skips a view that is the same. */
  version?: string;
  events?: TransportEvent[];
  moderatorAway?: boolean;
  playerId?: string;
  error?: string;
  reason?: string;
}

interface ActionResponse extends StateResponse {
  ack?: Record<string, unknown>;
  closed?: boolean;
}

function transportHeaders(auth: SocketAuth): Record<string, string> {
  if (auth.moderatorSession) return { 'x-moderator-session': auth.moderatorSession };
  if (auth.playerToken) return { 'x-player-token': auth.playerToken };
  if (auth.spectatorToken) return { 'x-spectator-token': auth.spectatorToken };
  return {};
}

const POLL_INTERVAL_MS = 1000;
/** While nobody is looking at this page. */
const HIDDEN_POLL_INTERVAL_MS = 3000;
// Longer than the server keeps retrying an action that collided with another one.
const ACTION_TIMEOUT_MS = 15_000;

async function voiceRequest<T>(auth: SocketAuth, step: 'join' | 'ready'): Promise<T> {
  return request<T>(`/api/rooms/${encodeURIComponent(auth.code)}/voice/${step}`, {
    method: 'POST',
    headers: transportHeaders(auth)
  });
}

export function requestVoiceTicket(auth: SocketAuth): Promise<{ url: string; token: string }> {
  return voiceRequest(auth, 'join');
}

/** Tells the server this device is connected, so it can open the microphone. */
export function openVoice(auth: SocketAuth): Promise<{ ok: boolean }> {
  return voiceRequest(auth, 'ready');
}

export class RoomSocket {
  connected = false;
  private listeners = new Map<string, Set<Listener>>();
  private timer: number | null = null;
  private inFlight = false;
  private abort: AbortController | null = null;
  private stopped = false;
  private firstResolved = false;
  private version = '';
  /** Counts actions, so an update that set out before one cannot undo what it showed. */
  private actions = 0;
  private moderatorAway: boolean | null = null;

  constructor(private auth: SocketAuth) {
    // Defer the first poll by one tick: React StrictMode mounts, unmounts and
    // remounts effects in the same task, and an immediate fetch would be
    // aborted mid-flight (net::ERR_ABORTED) on the throwaway first mount.
    this.timer = window.setTimeout(() => {
      this.timer = null;
      void this.poll();
    }, 0);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  /** Picking the phone up again shows the game as it is now, not as it was. */
  private onVisible = (): void => {
    if (document.hidden || this.timer === null) return;
    window.clearTimeout(this.timer);
    this.timer = null;
    void this.poll();
  };

  on(event: string, listener: Listener): void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
  }

  once(event: string, listener: Listener): void {
    const wrapper: Listener = (payload) => {
      this.off(event, wrapper);
      listener(payload);
    };
    this.on(event, wrapper);
  }

  off(event: string, listener: Listener): void {
    this.listeners.get(event)?.delete(listener);
  }

  disconnect(): void {
    this.stop();
  }

  async request(event: string, payload: unknown = {}): Promise<Record<string, unknown>> {
    if (this.stopped || !this.connected) throw new Error('offline');
    this.actions += 1;
    const controller = new AbortController();
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ACTION_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(`/api/rooms/${encodeURIComponent(this.auth.code)}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...transportHeaders(this.auth) },
        body: JSON.stringify({ event, payload }),
        signal: controller.signal
      });
    } catch {
      window.clearTimeout(timeout);
      if (timedOut) return { ok: false, error: 'timeout' };
      throw new Error('disconnected');
    }
    window.clearTimeout(timeout);
    const data = await res.json().catch(() => null) as ActionResponse | null;
    this.actions += 1;
    if (res.status === 404) {
      this.emit('room.closed', { reason: data?.reason ?? 'not_found' });
      this.connected = false;
      this.stop();
      return { ok: false, error: 'not_found' };
    }
    if (res.status === 403 && data?.error === 'player_removed') {
      this.emit('player.kicked', {});
      this.connected = false;
      this.stop();
      return { ok: false, error: 'player_removed' };
    }
    if (res.status === 401 || res.status === 403) {
      const message = data?.error ?? 'unauthorized';
      this.emit('auth.error', { error: message });
      return { ok: false, error: message };
    }
    if (!res.ok || !data) throw new Error('request_failed');
    if (data.closed) {
      this.connected = false;
      this.stop();
      this.emit('room.closed', { reason: 'closed' });
    } else {
      this.applyEvents(data.events);
      this.applyPresence(data.moderatorAway);
      this.deliverView(data);
    }
    return data.ack && typeof data.ack === 'object' ? data.ack : { ok: true };
  }

  private emit(event: string, payload?: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of [...set]) listener(payload as never);
  }

  private applyEvents(events: TransportEvent[] | undefined): void {
    for (const entry of events ?? []) this.emit(entry.event, entry.payload);
  }

  private applyPresence(away = false): void {
    if (away === this.moderatorAway) return;
    this.moderatorAway = away;
    this.emit('moderator.presence', { away });
  }

  private deliverView({ role, view, version }: StateResponse): void {
    if (!role || !view || (version && version === this.version)) return;
    this.version = version ?? '';
    this.emit('state.sync', { role, view });
  }

  private stop(): void {
    this.stopped = true;
    document.removeEventListener('visibilitychange', this.onVisible);
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    this.abort?.abort();
  }

  private resolveFirstError(message: string): void {
    if (this.firstResolved) return;
    this.firstResolved = true;
    this.emit('connect_error', new Error(message));
  }

  private async poll(): Promise<void> {
    if (this.stopped || this.inFlight) return;
    this.inFlight = true;
    const { actions } = this;
    const controller = new AbortController();
    this.abort = controller;
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    let res: Response | null = null;
    try {
      res = await fetch(`/api/rooms/${encodeURIComponent(this.auth.code)}/state`, {
        headers: { ...transportHeaders(this.auth), ...(this.version && { 'x-view-version': this.version }) },
        cache: 'no-store',
        signal: controller.signal
      });
    } catch {
      res = null;
    } finally {
      window.clearTimeout(timeout);
      this.inFlight = false;
      this.abort = null;
    }
    if (this.stopped) return;
    if (!res) {
      this.goOffline('network');
      this.schedule();
      return;
    }
    const data = await res.json().catch(() => null) as StateResponse | null;
    if (res.status === 404) {
      this.resolveFirstError('Room not found.');
      this.emit('room.closed', { reason: data?.reason ?? 'not_found' });
      this.stop();
      return;
    }
    if (res.status === 403 && data?.error === 'player_removed') {
      this.resolveFirstError('player_removed');
      this.emit('player.kicked', {});
      this.stop();
      return;
    }
    if (res.status === 403 && data?.error === 'spectator_promoted') {
      this.emit('spectator.promoted', { playerId: data.playerId });
      this.stop();
      return;
    }
    if (res.status === 401 || res.status === 403) {
      const message = data?.error ?? 'unauthorized';
      this.resolveFirstError(message);
      this.emit('auth.error', { error: message });
      this.stop();
      return;
    }
    if (!res.ok || !data) {
      this.goOffline('server');
      this.schedule();
      return;
    }
    this.firstResolved = true;
    if (!this.connected) {
      this.connected = true;
      this.emit('connect');
    }
    this.applyEvents(data.events);
    this.applyPresence(data.moderatorAway);
    if (actions === this.actions) this.deliverView(data);
    this.schedule();
  }

  private goOffline(reason: string): void {
    if (!this.firstResolved) {
      this.firstResolved = true;
      this.connected = false;
      this.emit('connect_error', new Error(reason));
      return;
    }
    if (this.connected) {
      this.connected = false;
      this.emit('disconnect');
    }
  }

  private schedule(): void {
    if (this.stopped) return;
    this.timer = window.setTimeout(() => {
      this.timer = null;
      void this.poll();
    }, document.hidden ? HIDDEN_POLL_INTERVAL_MS : POLL_INTERVAL_MS);
  }
}

export function createRoomSocket(auth: SocketAuth): RoomSocket {
  return new RoomSocket(auth);
}

export function emitAck<T extends AckResult = AckResult>(socket: RoomSocket | null, event: string, payload: unknown = {}): Promise<T> {
  if (!socket || !socket.connected) return Promise.reject(new Error('offline'));
  return socket.request(event, payload) as Promise<T>;
}

/* ---------- localStorage ---------- */

const LANG_KEY = 'moonlit.lang';
const SOUND_KEY = 'moonlit.sound';
const RELOAD_KEY = 'moonlit.reloaded';
const PICTURE_KEY = 'moonlit.picture';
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
  /** True at most once a minute, so a page that cannot load its files does not reload for ever. */
  claimReload(): boolean {
    const now = Date.now();
    if (now - Number(safeGet(RELOAD_KEY) ?? 0) < 60_000) return false;
    safeSet(RELOAD_KEY, String(now));
    return true;
  },
  getLang(): Language {
    return safeGet(LANG_KEY) === 'th' ? 'th' : 'en';
  },
  setLang(lang: Language): void {
    safeSet(LANG_KEY, lang);
    document.documentElement.lang = lang;
  },
  /** The player's picture, kept on this device for the next room. */
  getPicture(): string | null {
    return safeGet(PICTURE_KEY);
  },
  setPicture(picture: string | null): void {
    if (picture) safeSet(PICTURE_KEY, picture);
    else safeRemove(PICTURE_KEY);
  },
  getSound(): boolean {
    return safeGet(SOUND_KEY) !== 'off';
  },
  setSound(on: boolean): void {
    safeSet(SOUND_KEY, on ? 'on' : 'off');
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
    if (err.message === 'network' || err.message === 'storage_not_configured') return fallback;
    return err.message;
  }
  if (err instanceof Error) {
    if (err.message === 'timeout' || err.message === 'offline' || err.message === 'disconnected') return fallback;
    return err.message;
  }
  if (typeof err === 'string' && err) return err;
  return fallback;
}

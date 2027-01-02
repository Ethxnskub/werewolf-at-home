import type { AccountRecord } from '../../shared/accounts';
import { ROOM_CODE_LENGTH } from '../../shared/constants';
import type { SavedLineup } from '../../shared/lineups';
import type { RoomSummaryView } from '../../shared/views';
import { storage } from '../storage';
import type {
  AccountSession,
  AccountView,
  CreateRoomResponse,
  GameSettings,
  JoinResponse,
  Language,
  ModeratorSessionResponse,
  ReconnectPollResponse,
  RoomStatus,
  SocketAuth,
  SpectateResponse,
  StatsView,
} from './types';

export class ApiError extends Error {
  constructor(
    /** 0 when the server could not be reached. */
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** The server understood and said no, so asking again will not help. */
  get refused(): boolean {
    return this.status >= 400 && this.status < 500;
  }
}

/** Codes that say nothing to a player. The caller's own words are better. */
const UNHELPFUL = ['network', 'storage_not_configured', 'timeout', 'offline', 'disconnected'];

export function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && !UNHELPFUL.includes(error.message) ? error.message : fallback;
}

function fallbackCode(status: number): string {
  if (status === 401 || status === 403) return 'unauthorized';
  return status === 404 ? 'not_found' : 'request_failed';
}

async function request<T>(path: string, { headers, ...init }: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...headers } }).catch(() => {
    throw new ApiError(0, 'network');
  });
  const data = (await response.json().catch(() => null)) as (T & { error?: unknown }) | null;
  if (response.ok) return data as T;
  throw new ApiError(response.status, typeof data?.error === 'string' ? data.error : fallbackCode(response.status));
}

function post<T>(path: string, body?: unknown, headers?: HeadersInit): Promise<T> {
  return request<T>(path, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body), headers });
}

export function roomPath(code: string, rest = ''): string {
  return `/api/rooms/${encodeURIComponent(code)}${rest}`;
}

/** Says who is asking. */
export function authHeaders(auth: Omit<SocketAuth, 'code'>): Record<string, string> {
  if (auth.moderatorSession) return { 'x-moderator-session': auth.moderatorSession };
  if (auth.playerToken) return { 'x-player-token': auth.playerToken };
  if (auth.spectatorToken) return { 'x-spectator-token': auth.spectatorToken };
  return {};
}

const accountHeaders = (): Record<string, string> => {
  const token = storage.getAccountToken();
  return token ? { 'x-account-token': token } : {};
};

const moderatorHeaders = () => ({ 'x-moderator-session': storage.getModeratorToken() ?? '' });

/* ---------- moderator ---------- */

export function verifyModeratorPassword(password: string): Promise<ModeratorSessionResponse> {
  return post('/api/moderator/auth', { password });
}

export function fetchModeratorSession(token: string): Promise<{ ok: boolean }> {
  return request('/api/moderator/session', { headers: { 'x-moderator-session': token } });
}

export async function fetchRooms(): Promise<RoomSummaryView[]> {
  return (await request<{ rooms: RoomSummaryView[] }>('/api/moderator/rooms', { headers: moderatorHeaders() })).rooms;
}

const lineupsOf = async (answer: Promise<{ lineups: SavedLineup[] }>) => (await answer).lineups;

export const fetchLineups = () => lineupsOf(request('/api/moderator/lineups', { headers: moderatorHeaders() }));

export const storeLineup = (lineup: SavedLineup) =>
  lineupsOf(request('/api/moderator/lineups', { method: 'PUT', headers: moderatorHeaders(), body: JSON.stringify(lineup) }));

export const removeLineup = (name: string) =>
  lineupsOf(request(`/api/moderator/lineups/${encodeURIComponent(name)}`, { method: 'DELETE', headers: moderatorHeaders() }));

export function createRoom(settings: GameSettings): Promise<CreateRoomResponse> {
  return post('/api/rooms', settings, moderatorHeaders());
}

/** Tells the server when nobody is looking at this page, as it may not be heard from again. */
export const pageHeader = (): Record<string, string> => (document.hidden ? { 'x-page': 'hidden' } : {});

/** Says that a seat is still taken, while whoever has it looks at something else. */
export function keepSeat(auth: SocketAuth): Promise<unknown> {
  return request(roomPath(auth.code, '/state'), { headers: { ...authHeaders(auth), ...pageHeader() }, keepalive: true });
}

/** Gives the seat back. Sent on the way out, so nobody waits for the answer. */
export function leaveSeat(auth: SocketAuth): void {
  void request(roomPath(auth.code, '/action'), {
    method: 'POST',
    headers: authHeaders(auth),
    body: JSON.stringify({ event: 'player.leave' }),
    keepalive: true
  }).catch(() => undefined);
}

/* ---------- accounts ---------- */

/** Whether this server has accounts, and who is logged in on this device. */
export function fetchAccount(): Promise<{ on: boolean; account: AccountView | null }> {
  return request('/api/account', { headers: accountHeaders() });
}

/** Sends a code to the address. The ticket belongs to it. */
export function registerAccount(details: { email: string; username: string; password: string; language: Language }): Promise<{ ticket: string }> {
  return post('/api/account/register', details);
}

/** Another code for the same ticket. */
export function resendCode(ticket: string): Promise<{ ok: boolean }> {
  return post('/api/account/resend', { ticket });
}

export function fetchAccountRecord(): Promise<AccountRecord> {
  return request('/api/account/record', { headers: accountHeaders() });
}

export function confirmAccount(ticket: string, code: string): Promise<AccountSession> {
  return post('/api/account/verify', { ticket, code });
}

export function logIn(login: string, password: string): Promise<AccountSession> {
  return post('/api/account/login', { login, password });
}

export function forgotPassword(email: string, language: Language): Promise<{ ticket: string }> {
  return post('/api/account/forgot', { email, language });
}

export function resetPassword(ticket: string, code: string, password: string): Promise<AccountSession> {
  return post('/api/account/reset', { ticket, code, password });
}

export function logOut(): Promise<{ ok: boolean }> {
  return post('/api/account/logout', undefined, accountHeaders());
}

export function deleteAccount(password: string): Promise<{ ok: boolean }> {
  return request('/api/account', { method: 'DELETE', headers: accountHeaders(), body: JSON.stringify({ password }) });
}

/* ---------- getting into a room ---------- */

export function normalizeCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, ROOM_CODE_LENGTH);
}

export function checkRoom(code: string): Promise<RoomStatus> {
  return request(roomPath(code));
}

export function joinRoom(code: string, name: string, language: Language): Promise<JoinResponse> {
  return post(roomPath(code, '/join'), { name, language }, accountHeaders());
}

export function spectateRoom(code: string, name: string, language: Language): Promise<SpectateResponse> {
  return post(roomPath(code, '/spectate'), { name, language }, accountHeaders());
}

export function createReconnectRequest(code: string, name: string, language: Language): Promise<{ requestId: string }> {
  return post(roomPath(code, '/reconnect-requests'), { name, language });
}

export function pollReconnectRequest(code: string, requestId: string): Promise<ReconnectPollResponse> {
  return request(roomPath(code, `/reconnect-requests/${encodeURIComponent(requestId)}`));
}

/* ---------- inside a room ---------- */

/** Null goes back to the initials. */
export function saveAvatar(auth: SocketAuth, picture: string | null): Promise<{ avatar: string | null }> {
  return request(roomPath(auth.code, '/avatar'), { method: 'PUT', headers: authHeaders(auth), body: JSON.stringify({ picture }) });
}

export function requestVoiceTicket(auth: SocketAuth): Promise<{ url: string; token: string }> {
  return post(roomPath(auth.code, '/voice/join'), undefined, authHeaders(auth));
}

/** Tells the server this device is connected, so it can open the microphone. */
export function openVoice(auth: SocketAuth): Promise<{ ok: boolean }> {
  return post(roomPath(auth.code, '/voice/ready'), undefined, authHeaders(auth));
}

/* ---------- past games ---------- */

/** Wins and past games across every game night. Needs a seat in the room, or a moderator session without one. */
export function fetchStats(auth: SocketAuth | null): Promise<StatsView> {
  return auth ? request(roomPath(auth.code, '/stats'), { headers: authHeaders(auth) }) : request('/api/stats', { headers: moderatorHeaders() });
}

export function deletePastGame(id: string): Promise<{ ok: boolean }> {
  return request(`/api/stats/games/${encodeURIComponent(id)}`, { method: 'DELETE', headers: moderatorHeaders() });
}

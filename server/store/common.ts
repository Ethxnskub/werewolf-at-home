import type { GameTimers } from '../../shared/timers.js';
import type { RoleAccess } from '../../shared/views.js';
import type { Language } from '../game/types.js';

export const ROOM_TTL_MS = 24 * 60 * 60 * 1000;
export type Statement = { sql: string; args: Array<string | number | null> };

export const STALE_REQUEST_MS = 24 * 60 * 60 * 1000;

export interface RoomRecord {
  id: string;
  code: string;
  status: string;
  revealOnDeath: boolean;
  amuletOn: boolean;
  auto: boolean;
  timers: GameTimers;
  voiceOn: boolean;
  /** The talking rules LiveKit was last given, or `failed:<time>`. */
  voiceApplied: string;
  createdAt: number;
  expiresAt: number;
}

/** What a phone last said about the page: in view, behind a locked screen or another app, or closed. */
export type PageState = 'open' | 'hidden' | 'closed';

export interface PlayerRecord {
  id: string;
  roomId: string;
  name: string;
  seatNo: number;
  tokenHash: string;
  connected: boolean;
  voiceMuted: boolean;
  /** When the moderator last reminded them that everyone is waiting. */
  nudgedAt: number;
  /** Since when their seat waits for them. Zero while they are here, or while nobody needs them. */
  awaySince: number;
  page: PageState;
  avatar: string | null;
  language: Language;
  createdAt: number;
  lastSeenAt: number;
  /** Both null for a guest, and everyone is one where there are no accounts. */
  accountId: string | null;
  username: string | null;
}

export interface SpectatorRecord {
  id: string;
  roomId: string;
  name: string;
  tokenHash: string;
  language: Language;
  roleAccess: RoleAccess;
  createdAt: number;
  lastSeenAt: number;
  accountId: string | null;
  username: string | null;
}

export interface SnapshotSummary {
  id: number;
  seq: number;
  round: number;
  phase: string;
  label: string;
  createdAt: number;
}

export type ReconnectStatus = 'pending' | 'approved' | 'denied';

export interface ReconnectRequestRecord {
  id: string;
  roomId: string;
  name: string;
  language: Language;
  status: ReconnectStatus;
  createdAt: number;
  issuedToken?: string | null;
}

export interface RoomRow {
  id: string;
  code: string;
  moderator_key_hash: string;
  status: string;
  reveal_on_death: number;
  amulet_on: number;
  day_seconds: number;
  nomination_seconds: number;
  vote_seconds: number;
  turn_seconds: number;
  away_seconds: number;
  auto_on: number;
  voice_on: number;
  voice_applied: string;
  created_at: number;
  expires_at: number;
}

export interface PlayerRow {
  id: string;
  room_id: string;
  name: string;
  seat_no: number;
  token_hash: string;
  connected: number;
  voice_muted: number;
  nudged_at: number;
  away_since: number;
  page: string;
  avatar_id: string | null;
  language: string;
  created_at: number;
  last_seen_at: number;
  account_id: string | null;
  username: string | null;
}

export interface ReconnectRow {
  id: string;
  room_id: string;
  name: string;
  language: string;
  status: string;
  created_at: number;
  issued_token: string | null;
  player_id: string | null;
}

export interface GameRow {
  state_json: string;
  version: number;
}

export interface SpectatorRow {
  id: string;
  room_id: string;
  name: string;
  token_hash: string;
  language: string;
  role_access: string;
  created_at: number;
  last_seen_at: number;
  account_id: string | null;
  username: string | null;
}

export interface SnapshotRow {
  id: number;
  seq: number;
  round: number;
  phase: string;
  label: string;
  created_at: number;
}

export function normalizeLanguage(language: string | undefined | null): Language {
  return language === 'th' ? 'th' : 'en';
}

export function mapRoom(row: RoomRow): RoomRecord {
  return {
    id: row.id,
    code: row.code,
    status: row.status,
    revealOnDeath: Boolean(row.reveal_on_death),
    amuletOn: Boolean(row.amulet_on),
    auto: Boolean(row.auto_on),
    timers: {
      day: Number(row.day_seconds),
      nomination: Number(row.nomination_seconds),
      vote: Number(row.vote_seconds),
      turn: Number(row.turn_seconds),
      away: Number(row.away_seconds),
    },
    voiceOn: Boolean(row.voice_on),
    voiceApplied: row.voice_applied,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

export function mapPlayer(row: PlayerRow): PlayerRecord {
  return {
    id: row.id,
    roomId: row.room_id,
    name: row.name,
    seatNo: row.seat_no,
    tokenHash: row.token_hash,
    connected: Boolean(row.connected),
    voiceMuted: Boolean(row.voice_muted),
    nudgedAt: Number(row.nudged_at ?? 0),
    awaySince: Number(row.away_since ?? 0),
    page: row.page === 'hidden' || row.page === 'closed' ? row.page : 'open',
    avatar: row.avatar_id ?? null,
    language: normalizeLanguage(row.language),
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    accountId: row.account_id ?? null,
    username: row.username ?? null,
  };
}

export function mapSpectator(row: SpectatorRow): SpectatorRecord {
  return {
    id: row.id,
    roomId: row.room_id,
    name: row.name,
    tokenHash: row.token_hash,
    language: normalizeLanguage(row.language),
    roleAccess: row.role_access === 'approved' || row.role_access === 'denied' ? row.role_access : 'pending',
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    accountId: row.account_id ?? null,
    username: row.username ?? null,
  };
}

export function mapReconnect(row: ReconnectRow): ReconnectRequestRecord {
  return {
    id: row.id,
    roomId: row.room_id,
    name: row.name,
    language: normalizeLanguage(row.language),
    status: row.status as ReconnectStatus,
    createdAt: row.created_at,
    issuedToken: row.issued_token ?? null,
  };
}


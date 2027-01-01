import type { Language, StoredSession } from './api';

const LANG_KEY = 'moonlit.lang';
const SOUND_KEY = 'moonlit.sound';
const RELOAD_KEY = 'moonlit.reloaded';
const PICTURE_KEY = 'moonlit.picture';
const NAMES_KEY = 'moonlit.names';
const KEPT_NAMES = 4;
const INSTALL_KEY = 'moonlit.install';
const HOST_PREFIX = 'moonlit.host.';
const PLAYER_PREFIX = 'moonlit.player.';
const SPECTATOR_PREFIX = 'moonlit.spectator.';
const MODERATOR_ACCESS_KEY = 'moonlit.moderator.access';
const ACCOUNT_KEY = 'moonlit.account';
const PENDING_CODE_KEY = 'moonlit.code';
/** As long as a page that was left may still find its way back to the code. */
const PENDING_CODE_MS = 30 * 60 * 1000;

/** A code that is on its way by email. Without the code itself the ticket is worth nothing. */
export interface PendingCode {
  purpose: 'register' | 'reset';
  ticket: string;
  email: string;
  sentAt: number;
}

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

/** Undefined fields or broken text count as no session. */
function readSession(key: string): StoredSession | null {
  try {
    const { playerId, token, name } = JSON.parse(safeGet(key) ?? '{}') as Partial<StoredSession>;
    if (typeof token !== 'string' || typeof playerId !== 'string') return null;
    return { playerId, token, ...(typeof name === 'string' && { name }) };
  } catch {
    return null;
  }
}

/** Everything this app remembers on a device. Works without storage, it just forgets. */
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
  /** Names played with on this device, the latest first. */
  getNames(): string[] {
    try {
      const names: unknown = JSON.parse(safeGet(NAMES_KEY) ?? '[]');
      return Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string').slice(0, KEPT_NAMES) : [];
    } catch {
      return [];
    }
  },
  /** Keeps a name for the join page, and with the seat in a room if there is one. */
  rememberName(name: string, code?: string): void {
    const others = storage.getNames().filter((known) => known !== name);
    safeSet(NAMES_KEY, JSON.stringify([name, ...others].slice(0, KEPT_NAMES)));
    const seat = code && storage.getPlayerSession(code);
    if (seat && seat.name !== name) storage.savePlayerSession(code, { ...seat, name });
  },
  getAccountToken(): string | null {
    return safeGet(ACCOUNT_KEY);
  },
  setAccountToken(token: string | null): void {
    if (token) safeSet(ACCOUNT_KEY, token);
    else safeRemove(ACCOUNT_KEY);
  },
  getPendingCode(): PendingCode | null {
    try {
      const code = JSON.parse(safeGet(PENDING_CODE_KEY) ?? 'null') as PendingCode | null;
      return code && code.ticket && Date.now() - code.sentAt < PENDING_CODE_MS ? code : null;
    } catch {
      return null;
    }
  },
  setPendingCode(code: PendingCode | null): void {
    if (code) safeSet(PENDING_CODE_KEY, JSON.stringify(code));
    else safeRemove(PENDING_CODE_KEY);
  },
  /** Every seat and place to watch that this device has. */
  forgetSeats(): void {
    for (const prefix of [PLAYER_PREFIX, SPECTATOR_PREFIX]) for (const code of listCodes(prefix)) safeRemove(prefix + code);
  },
  /** Whether someone has waved away the offer to add the game to the home screen. */
  isInstallHintClosed(): boolean {
    return safeGet(INSTALL_KEY) === 'closed';
  },
  closeInstallHint(): void {
    safeSet(INSTALL_KEY, 'closed');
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
  getPlayerSession: (code: string) => readSession(PLAYER_PREFIX + code),
  savePlayerSession: (code: string, session: StoredSession) => safeSet(PLAYER_PREFIX + code, JSON.stringify(session)),
  clearPlayerSession: (code: string) => safeRemove(PLAYER_PREFIX + code),
  getSpectatorSession: (code: string) => readSession(SPECTATOR_PREFIX + code),
  saveSpectatorSession: (code: string, session: StoredSession) => safeSet(SPECTATOR_PREFIX + code, JSON.stringify(session)),
  clearSpectatorSession: (code: string) => safeRemove(SPECTATOR_PREFIX + code),
  listHostCodes(): string[] {
    return listCodes(HOST_PREFIX).filter((code) => Boolean(safeGet(`${HOST_PREFIX}${code}`)));
  },
  listPlayerCodes(): string[] {
    return listCodes(PLAYER_PREFIX).filter((code) => Boolean(storage.getPlayerSession(code)));
  }
};

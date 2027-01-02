import { authHeaders, pageHeader, roomPath } from './http';
import type { RoomView, SocketAuth } from './types';

const POLL_INTERVAL_MS = 1000;
/** While nobody is looking at this page. */
const HIDDEN_POLL_INTERVAL_MS = 3000;
const POLL_TIMEOUT_MS = 8000;
// Longer than the server keeps retrying an action that collided with another one.
const ACTION_TIMEOUT_MS = 15_000;

/**
 * A scene opens on every screen this long after it began on the server. By then each
 * of them has asked for news, so a table sees and hears it at the same moment.
 */
const SCENE_LEAD_MS = 1500;
/** Whoever picks up their phone later than this finds the scene already open. */
const SCENE_LATE_MS = 2500;

/** Nothing to wait for: the lobby, and roles that are being dealt. */
const NO_SCENE = { id: 0, age: SCENE_LEAD_MS };

/** What came of something the player or the moderator did. */
export interface ActionResult {
  ok: boolean;
  error?: string;
}

/** Why someone is no longer in the room. Nothing more arrives after this. */
export type Departure =
  | { reason: 'closed' }
  | { reason: 'kicked' }
  /** The seat was given up, as nothing was heard from this phone for too long. */
  | { reason: 'lost' }
  | { reason: 'refused'; message?: string }
  | { reason: 'promoted'; playerId: string };

export interface RoomListener {
  /** `late` when this shows a scene that the others have seen before. */
  onView: (view: RoomView, late: boolean) => void;
  /** A new scene is about to open, and what is on screen no longer counts. */
  onChanging: (changing: boolean) => void;
  onOnline: (online: boolean) => void;
  onHostAway: (away: boolean) => void;
  onDeparture: (departure: Departure) => void;
}

interface Update {
  view?: RoomView | null;
  /** Names the content of `view`. Sent back with the next update, which then skips a view that is the same. */
  version?: string;
  /** The last thing that all screens show together, and how many milliseconds ago it began. */
  scene?: { id: number; age: number };
  moderatorAway?: boolean;
  ack?: ActionResult;
  closed?: boolean;
  error?: string;
  playerId?: string;
  lost?: boolean;
}

function sendAction(auth: SocketAuth, event: string, payload: unknown, signal?: AbortSignal): Promise<Response> {
  return fetch(roomPath(auth.code, '/action'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders(auth) },
    body: JSON.stringify({ event, payload }),
    signal
  });
}

/** Gives up after a while. Older phones have no `AbortSignal.timeout`. */
function timeLimit(ms: number): { controller: AbortController; done: () => void } {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), ms);
  return { controller, done: () => window.clearTimeout(timer) };
}

/** Closes a room from outside. It may already be gone. */
export async function closeRoom(auth: SocketAuth): Promise<void> {
  await sendAction(auth, 'room.leave', {}).catch(() => undefined);
}

function departureFrom(status: number, update: Update | null): Departure | null {
  if (status === 404 || update?.closed) return { reason: 'closed' };
  if (status !== 401 && status !== 403) return null;
  if (update?.error === 'player_removed') return { reason: update.lost ? 'lost' : 'kicked' };
  if (update?.error === 'spectator_promoted' && update.playerId) return { reason: 'promoted', playerId: update.playerId };
  return { reason: 'refused', message: update?.error };
}

/** Keeps one screen up to date by asking for the room every second, and carries out its actions. */
export class RoomConnection {
  private online = false;
  private stopped = false;
  private timer: number | undefined;
  private polling: AbortController | null = null;
  private version = '';
  /** Counts actions, so an update that set out before one cannot undo what it showed. */
  private actions = 0;
  private hostAway: boolean | null = null;
  /** The scene on screen. Undefined until there is a view. */
  private scene: number | undefined;
  /** What to show once the next scene opens. */
  private next: RoomView | null = null;
  private opening: number | undefined;

  constructor(
    private auth: SocketAuth,
    private listener: RoomListener
  ) {
    // React StrictMode mounts, unmounts and mounts again in one go. Waiting a
    // moment keeps the throwaway first one from sending a request.
    this.schedule(0);
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('pagehide', this.onClose);
  }

  stop(): void {
    this.stopped = true;
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('pagehide', this.onClose);
    window.clearTimeout(this.timer);
    window.clearTimeout(this.opening);
    this.polling?.abort();
  }

  /** Rejects when the server could not be reached. */
  async act(event: string, payload: unknown = {}): Promise<ActionResult> {
    if (this.stopped || !this.online) throw new Error('offline');
    this.actions += 1;
    const { controller, done } = timeLimit(ACTION_TIMEOUT_MS);
    const response = await sendAction(this.auth, event, payload, controller.signal).catch(() => null);
    done();
    if (!response) throw new Error(controller.signal.aborted ? 'timeout' : 'disconnected');
    const update = (await response.json().catch(() => null)) as Update | null;
    this.actions += 1;
    const departure = departureFrom(response.status, update);
    if (departure) {
      this.depart(departure);
      return update?.ack ?? { ok: false, error: update?.error ?? 'not_found' };
    }
    if (!response.ok || !update) throw new Error('request_failed');
    this.show(update);
    return update.ack ?? { ok: true };
  }

  /** Picking the phone up again shows the game as it is now, not as it was. */
  private onVisible = (): void => {
    if (document.hidden) this.tell('hidden');
    else if (!this.polling) this.schedule(0);
  };

  /** A page that is only put aside, to come back to, is not closed. */
  private onClose = ({ persisted }: PageTransitionEvent): void => {
    if (!persisted) this.tell('closed');
  };

  /** A last word before this phone goes quiet. Without it, a locked screen would look like a lost connection. */
  private tell(page: 'hidden' | 'closed'): void {
    if (!this.auth.playerToken) return;
    void fetch(roomPath(this.auth.code, '/state'), {
      headers: { ...authHeaders(this.auth), 'x-page': page, 'x-view-version': this.version },
      cache: 'no-store',
      keepalive: true
    }).catch(() => undefined);
  }

  private schedule(ms: number): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.poll(), ms);
  }

  private async poll(): Promise<void> {
    const { actions } = this;
    const { controller, done } = timeLimit(POLL_TIMEOUT_MS);
    this.polling = controller;
    const response = await fetch(roomPath(this.auth.code, '/state'), {
      headers: { ...authHeaders(this.auth), ...pageHeader(), ...(this.version && { 'x-view-version': this.version }) },
      cache: 'no-store',
      signal: controller.signal
    }).catch(() => null);
    const update = (await response?.json().catch(() => null)) as Update | null;
    done();
    this.polling = null;
    if (this.stopped) return;

    const departure = response && departureFrom(response.status, update);
    if (departure) {
      this.depart(departure);
      return;
    }
    const worked = Boolean(response?.ok && update);
    this.setOnline(worked);
    if (worked) this.show(update!, actions === this.actions);
    this.schedule(document.hidden ? HIDDEN_POLL_INTERVAL_MS : POLL_INTERVAL_MS);
  }

  private show({ view, version = '', scene = NO_SCENE, moderatorAway = false }: Update, isLatest = true): void {
    if (moderatorAway !== this.hostAway) {
      this.hostAway = moderatorAway;
      this.listener.onHostAway(moderatorAway);
    }
    if (!view || !isLatest || (version && version === this.version)) return;
    this.version = version;
    const isNew = this.scene !== undefined && scene.id !== this.scene;
    const wait = SCENE_LEAD_MS - scene.age;
    if (isNew && wait > 0) {
      this.next = view;
      this.listener.onChanging(true);
      window.clearTimeout(this.opening);
      this.opening = window.setTimeout(() => this.open(this.next!, scene.id), wait);
      return;
    }
    this.open(view, scene.id, isNew && -wait > SCENE_LATE_MS);
  }

  private open(view: RoomView, scene: number, late = false): void {
    window.clearTimeout(this.opening);
    if (this.next) this.listener.onChanging(false);
    this.next = null;
    this.scene = scene;
    this.listener.onView(view, late);
  }

  private setOnline(online: boolean): void {
    if (online === this.online) return;
    this.online = online;
    this.listener.onOnline(online);
  }

  private depart(departure: Departure): void {
    this.stop();
    this.listener.onDeparture(departure);
  }
}

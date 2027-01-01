import { useCallback, useEffect, useRef, useState } from 'react';
import { RoomConnection, type ActionResult, type Departure, type Phase, type RoomView, type SocketAuth } from '../api';

export interface Room<V extends RoomView> {
  /** What this person may see. Null until the first answer. */
  view: V | null;
  /** The view opened a scene that the others saw a while ago, so it makes no show of it. */
  late: boolean;
  /** The next scene is about to open on every screen. Nothing can be done until then. */
  changing: boolean;
  online: boolean;
  hostAway: boolean;
  /** Set once this person is no longer in the room. */
  departure: Departure | null;
  /** Does something in the room. Rejects when the server could not be reached. */
  act: (event: string, payload?: unknown) => Promise<ActionResult>;
}

/** Keeps a screen connected to its room. Pass null while nobody is signed in. */
export function useRoom<V extends RoomView>(auth: SocketAuth | null): Room<V> {
  const [{ view, late }, setShown] = useState<{ view: V | null; late: boolean }>({ view: null, late: false });
  const [changing, setChanging] = useState(false);
  const [online, setOnline] = useState(false);
  const [hostAway, setHostAway] = useState(false);
  const [departure, setDeparture] = useState<Departure | null>(null);
  const connection = useRef<RoomConnection | null>(null);

  useEffect(() => {
    if (!auth) return;
    const current = new RoomConnection(auth, {
      onView: (next, isLate) => setShown({ view: next as V, late: isLate }),
      onChanging: setChanging,
      onOnline: setOnline,
      onHostAway: setHostAway,
      onDeparture: setDeparture
    });
    connection.current = current;
    setDeparture(null);
    setChanging(false);
    return () => {
      current.stop();
      connection.current = null;
    };
  }, [auth]);

  const act = useCallback(
    (event: string, payload?: unknown) => connection.current?.act(event, payload) ?? Promise.reject(new Error('offline')),
    []
  );
  return { view, late, changing, online, hostAway, departure, act };
}

/** For a screen whose buttons belong to a scene that is just ending. React 18 knows `inert` only as an attribute. */
export function whileChanging(changing: boolean): object {
  return changing ? { inert: '', 'data-changing': '' } : {};
}

/** Names the phase for a moment after it changed. Not for `quiet` ones, which are announced in another way. */
export function usePhaseBanner(phase: Phase | undefined, { ms, quiet }: { ms: number; quiet?: Phase }): Phase | null {
  const [shown, setShown] = useState<Phase | null>(null);
  const before = useRef<Phase>();
  useEffect(() => {
    const changed = before.current !== undefined && before.current !== phase;
    before.current = phase;
    if (!phase || !changed) return;
    setShown(phase === quiet ? null : phase);
    const timer = window.setTimeout(() => setShown(null), ms);
    return () => window.clearTimeout(timer);
  }, [phase, quiet, ms]);
  return shown;
}

/** True in the lobby when the game on this screen was ended before anyone had won it. */
export function useStoppedGame(phase: Phase | undefined): boolean {
  const before = useRef<Phase>();
  const [stopped, setStopped] = useState(false);
  useEffect(() => {
    const last = before.current;
    if (!phase || phase === last) return;
    before.current = phase;
    setStopped(phase === 'LOBBY' && last !== undefined && last !== 'ENDED');
  }, [phase]);
  return stopped;
}

/** A game is not a page to go back from: the back button stays in the room. */
export function useBackGuard(url: string): void {
  useEffect(() => {
    const stay = () => window.history.pushState({ roomGuard: true }, '', url);
    if (window.location.pathname !== url) window.history.replaceState({ roomGuard: true }, '', url);
    stay();
    window.addEventListener('popstate', stay);
    return () => window.removeEventListener('popstate', stay);
  }, [url]);
}

/** Each part of the game starts at the top of the page, and so does anything the game stops for. */
export function useScrollToTop(phase: Phase | undefined, round: number | undefined, stopped = false): void {
  useEffect(() => {
    if (phase !== undefined) window.scrollTo(0, 0);
  }, [phase, round, stopped]);
}

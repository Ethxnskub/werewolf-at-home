import { useCallback, useEffect, useRef, useState } from 'react';
import { RoomConnection, type ActionResult, type Departure, type Phase, type RoomView, type SocketAuth } from '../api';

export interface Room<V extends RoomView> {
  /** What this person may see. Null until the first answer. */
  view: V | null;
  online: boolean;
  hostAway: boolean;
  /** Set once this person is no longer in the room. */
  departure: Departure | null;
  /** Does something in the room. Rejects when the server could not be reached. */
  act: (event: string, payload?: unknown) => Promise<ActionResult>;
}

/** Keeps a screen connected to its room. Pass null while nobody is signed in. */
export function useRoom<V extends RoomView>(auth: SocketAuth | null): Room<V> {
  const [view, setView] = useState<V | null>(null);
  const [online, setOnline] = useState(false);
  const [hostAway, setHostAway] = useState(false);
  const [departure, setDeparture] = useState<Departure | null>(null);
  const connection = useRef<RoomConnection | null>(null);

  useEffect(() => {
    if (!auth) return;
    const current = new RoomConnection(auth, {
      onView: (next) => setView(next as V),
      onOnline: setOnline,
      onHostAway: setHostAway,
      onDeparture: setDeparture
    });
    connection.current = current;
    setDeparture(null);
    return () => {
      current.stop();
      connection.current = null;
    };
  }, [auth]);

  const act = useCallback(
    (event: string, payload?: unknown) => connection.current?.act(event, payload) ?? Promise.reject(new Error('offline')),
    []
  );
  return { view, online, hostAway, departure, act };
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

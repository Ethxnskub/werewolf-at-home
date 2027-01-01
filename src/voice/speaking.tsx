import { useSyncExternalStore } from 'react';

// Who is talking changes several times a second. It lives outside React's state so
// that a few words redraw one border, not the whole screen.

/** People pause between words. Without this the border would flicker with every breath. */
const HOLD_MS = 700;

let speaking: ReadonlySet<string> = new Set();
const ending = new Map<string, number>();
const listeners = new Set<() => void>();

function update(change: (next: Set<string>) => void): void {
  const next = new Set(speaking);
  change(next);
  speaking = next;
  listeners.forEach((listener) => listener());
}

export function reportSpeakers(now: ReadonlySet<string>): void {
  for (const id of now) {
    window.clearTimeout(ending.get(id));
    ending.delete(id);
    if (!speaking.has(id)) update((next) => next.add(id));
  }
  for (const id of speaking) {
    if (now.has(id) || ending.has(id)) continue;
    ending.set(
      id,
      window.setTimeout(() => {
        ending.delete(id);
        update((next) => next.delete(id));
      }, HOLD_MS)
    );
  }
}

export function clearSpeakers(): void {
  ending.forEach((timer) => window.clearTimeout(timer));
  ending.clear();
  if (speaking.size > 0) update((next) => next.clear());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A green border that flashes around the tile it is placed in while this person talks. */
export function TalkRing({ id }: { id: string }) {
  const on = useSyncExternalStore(
    subscribe,
    () => speaking.has(id),
    () => false
  );
  return <span className="talk-ring" data-on={on || undefined} aria-hidden="true" />;
}

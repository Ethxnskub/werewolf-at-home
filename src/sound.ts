import { useEffect, useRef } from 'react';

const NOMINATION = '/sounds/nomination.mp3';
/** A sound that could not start by now is about something that already happened. */
const LATE_MS = 1000;

let context: AudioContext | null = null;
const clips = new Map<string, Promise<AudioBuffer | null>>();

function audio(): AudioContext | null {
  if (!context && typeof window.AudioContext === 'function') context = new AudioContext();
  return context;
}

function loadClip(src: string): Promise<AudioBuffer | null> {
  let clip = clips.get(src);
  if (!clip) {
    clip = fetch(src)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error('sound missing'))))
      .then((bytes) => audio()?.decodeAudioData(bytes) ?? null)
      .catch(() => {
        // Try again next time instead of staying silent for the whole game.
        clips.delete(src);
        return null;
      });
    clips.set(src, clip);
  }
  return clip;
}

async function playClip(src: string): Promise<void> {
  const asked = performance.now();
  const ctx = audio();
  if (!ctx) return;
  const clip = await loadClip(src);
  if (!clip) return;
  // Stays pending until the first tap if the browser has not allowed sound yet.
  if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
  if (ctx.state !== 'running' || performance.now() - asked > LATE_MS) return;
  const source = ctx.createBufferSource();
  source.buffer = clip;
  source.connect(ctx.destination);
  source.start();
}

/**
 * Whether a view brings a nomination this screen has not announced.
 * `last` is undefined until the first view, so opening or reloading the page stays quiet.
 */
export function isNewNomination(last: string | null | undefined, current: string | null): boolean {
  return last !== undefined && current !== null && current !== last;
}

/** Plays once for each nomination. Pass undefined while there is no view yet. */
export function useNominationSound(nominationId: string | null | undefined): void {
  const last = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    void loadClip(NOMINATION);
    // Browsers allow sound only after a tap, and phones suspend it again after a lock or a call.
    const unlock = () => {
      const ctx = audio();
      if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    };
    const events = ['click', 'touchend', 'keydown'] as const;
    events.forEach((name) => window.addEventListener(name, unlock, { capture: true, passive: true }));
    return () => events.forEach((name) => window.removeEventListener(name, unlock, { capture: true }));
  }, []);

  useEffect(() => {
    if (nominationId === undefined) return;
    if (isNewNomination(last.current, nominationId)) void playClip(NOMINATION);
    // Keep the last one through the gaps, so an undo does not announce it twice.
    last.current = nominationId ?? last.current ?? null;
  }, [nominationId]);
}

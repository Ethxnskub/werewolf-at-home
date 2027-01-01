import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Phase } from '../shared/views';
import { storage } from './storage';

/** In the order a game needs them. */
const SOUNDS = ['night', 'dawn', 'death', 'nomination', 'vote', 'win', 'wolves'] as const;
export type SoundName = (typeof SOUNDS)[number];

/** A sound that could not start by now is about something that already happened. */
const LATE_MS = 1000;
/** Sounds start downloading this long after the game appears, so they never hold it up. */
const LOAD_DELAY_MS = 1200;
/** Sounds that arrive together follow each other this closely. */
const OVERLAP = 0.6;

let context: AudioContext | null = null;
let freeAt = 0;
const playing = new Set<AudioBufferSourceNode>();
const clips = new Map<SoundName, Promise<AudioBuffer | null>>();

function audio(): AudioContext | null {
  if (!context && typeof window.AudioContext === 'function') context = new AudioContext();
  return context;
}

function loadClip(name: SoundName): Promise<AudioBuffer | null> {
  let clip = clips.get(name);
  if (!clip) {
    clip = fetch(`/sounds/${name}.mp3`)
      .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error('sound missing'))))
      .then((bytes) => audio()?.decodeAudioData(bytes) ?? null)
      .catch(() => {
        // Try again next time instead of staying silent for the whole game.
        clips.delete(name);
        return null;
      });
    clips.set(name, clip);
  }
  return clip;
}

/* ---------- on/off, remembered on this device ---------- */

const listeners = new Set<() => void>();
let soundOn: boolean | null = null;

function isSoundOn(): boolean {
  soundOn ??= storage.getSound();
  return soundOn;
}

export function setSoundOn(on: boolean): void {
  soundOn = on;
  storage.setSound(on);
  if (on) void playSound('vote');
  else playing.forEach((source) => source.stop());
  listeners.forEach((listener) => listener());
}

export function useSoundOn(): boolean {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, isSoundOn);
}

async function playSound(name: SoundName): Promise<void> {
  const asked = performance.now();
  const ctx = isSoundOn() ? audio() : null;
  if (!ctx) return;
  const clip = await loadClip(name);
  if (!clip) return;
  // Stays pending until the first tap if the browser has not allowed sound yet.
  if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
  if (ctx.state !== 'running' || performance.now() - asked > LATE_MS || !isSoundOn()) return;
  const source = ctx.createBufferSource();
  source.buffer = clip;
  source.connect(ctx.destination);
  playing.add(source);
  source.onended = () => playing.delete(source);
  const start = Math.max(ctx.currentTime, freeAt);
  freeAt = start + clip.duration * OVERLAP;
  source.start(start);
}

/* ---------- which sound belongs to which moment ---------- */

export interface Moment {
  phase: Phase;
  nominationId: string | null;
  dead: string[];
  winner: string | null;
}

/** The parts of any view that sounds depend on. Undefined until there is a view. */
export function momentOf(
  view:
    | {
        phase: Phase;
        players: Array<{ id: string; alive: boolean }>;
        day?: { nomination?: { id: string } | null } | null;
        game?: { winner: string | null } | null;
        winner?: string | null;
      }
    | null
    | undefined
): Moment | undefined {
  if (!view) return undefined;
  return {
    phase: view.phase,
    nominationId: view.day?.nomination?.id ?? null,
    dead: view.players.filter((player) => !player.alive).map((player) => player.id),
    winner: view.game?.winner ?? view.winner ?? null
  };
}

/**
 * `now` belongs to something that just happened; `scene` opens the next part of
 * the game and waits until any announcement on screen has been closed.
 */
export function soundCues(before: Moment, after: Moment): { now: SoundName[]; scene: SoundName | null } {
  const now: SoundName[] = [];
  if (after.dead.some((id) => !before.dead.includes(id))) now.push('death');
  if (after.nominationId && after.nominationId !== before.nominationId) now.push('nomination');
  if (after.phase === before.phase) return { now, scene: null };
  if (after.phase === 'VOTING') now.push('vote');
  if (after.phase === 'NIGHT') return { now, scene: 'night' };
  if (after.phase === 'DAWN_REVIEW' && before.phase === 'NIGHT') return { now, scene: 'dawn' };
  if (after.phase === 'ENDED') {
    const dark = ['wolf', 'lone_wolf', 'vampire', 'cult', 'draw'].includes(after.winner ?? 'draw');
    return { now, scene: dark ? 'wolves' : 'win' };
  }
  return { now, scene: null };
}

/** Plays the sounds of a game. Opening or reloading the page stays quiet. */
export function useGameSounds(moment: Moment | undefined, hold = false): void {
  const last = useRef<Moment | undefined>(undefined);
  const waiting = useRef<SoundName | null>(null);
  const wanted = useSoundOn() && moment !== undefined;

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      for (const name of SOUNDS) {
        if (cancelled) return;
        await loadClip(name);
      }
    }, LOAD_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [wanted]);

  useEffect(() => {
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
    const before = last.current;
    if (moment) {
      // Keep the last nomination through the gaps, so an undo does not announce it twice.
      last.current = { ...moment, nominationId: moment.nominationId ?? before?.nominationId ?? null };
    }
    if (before && moment) {
      const { now, scene } = soundCues(before, moment);
      now.forEach((name) => void playSound(name));
      if (moment.phase !== before.phase) waiting.current = scene;
    }
    if (waiting.current && !hold) {
      void playSound(waiting.current);
      waiting.current = null;
    }
  }, [moment, hold]);
}

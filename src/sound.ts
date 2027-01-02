import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Phase } from '../shared/views';
import { storage } from './storage';
import { timerRemaining, type DayClock } from './time';

/**
 * In the order a game needs them. Phones keep them for a day, so a sound that
 * changes gets a new name.
 */
const SOUNDS = ['nightfall', 'dawn', 'day', 'death', 'nomination', 'vote', 'win', 'pack'] as const;
export type SoundName = (typeof SOUNDS)[number];

/** A sound that could not start by now is about something that already happened. */
const LATE_MS = 500;
/** Sounds start downloading this long after the game appears, so they never hold it up. */
const LOAD_DELAY_MS = 1200;
/** How long a scene waits for a death that came with it: until the curtain has closed. */
const AFTER_DEATH = 0.45;
/** How fast a sound makes room for the next one. */
const FADE = 0.5;

let context: AudioContext | null = null;
/** Everything that can be heard, with its volume until it starts to fade. */
const playing = new Map<AudioBufferSourceNode, GainNode | null>();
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
  else playing.forEach((_, source) => source.stop());
  listeners.forEach((listener) => listener());
}

export function useSoundOn(): boolean {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, isSoundOn);
}

/** Everything that still plays makes room, from `start` on the audio clock. */
function fadeOut(start: number): void {
  playing.forEach((volume, earlier) => {
    if (!volume) return;
    volume.gain.setValueAtTime(1, start);
    volume.gain.linearRampToValueAtTime(0, start + FADE);
    earlier.stop(start + FADE);
    playing.set(earlier, null);
  });
}

/**
 * Sounds belong to what is on screen right then, so none waits for another to
 * finish: a new one fades out whatever still plays. `delay` is in seconds.
 */
async function playSound(name: SoundName, delay = 0): Promise<void> {
  const asked = performance.now();
  const ctx = isSoundOn() ? audio() : null;
  if (!ctx) return;
  const clip = await loadClip(name);
  if (!clip) return;
  // Stays pending until the first tap if the browser has not allowed sound yet.
  if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
  if (ctx.state !== 'running' || performance.now() - asked > LATE_MS || !isSoundOn()) return;
  const start = ctx.currentTime + Math.max(0, delay - (performance.now() - asked) / 1000);
  fadeOut(start);
  const source = ctx.createBufferSource();
  const volume = ctx.createGain();
  source.buffer = clip;
  source.connect(volume).connect(ctx.destination);
  playing.set(source, volume);
  source.onended = () => playing.delete(source);
  source.start(start);
}

/* ---------- the last seconds of a clock ---------- */

const LAST_SECONDS = 10;
/** The very last ones are higher, so nobody has to look. */
const HURRY_SECONDS = 3;

/** A short knock, made here: it has to fall on the second, and a file would only be in the way. */
function playTick(second: number): void {
  const ctx = isSoundOn() ? audio() : null;
  if (ctx?.state !== 'running') return;
  const start = ctx.currentTime;
  const tone = ctx.createOscillator();
  const volume = ctx.createGain();
  tone.type = 'triangle';
  tone.frequency.value = second <= HURRY_SECONDS ? 1320 : 880;
  volume.gain.setValueAtTime(0.0001, start);
  volume.gain.exponentialRampToValueAtTime(0.22, start + 0.005);
  volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.09);
  tone.connect(volume).connect(ctx.destination);
  tone.start(start);
  tone.stop(start + 0.1);
}

/** When to tick for a clock that has this long left: which second, and how long until then. */
export function ticksFor(remaining: number | null): Array<{ second: number; wait: number }> {
  return Array.from({ length: LAST_SECONDS }, (_, index) => LAST_SECONDS - index).flatMap((second) => {
    const wait = (remaining ?? 0) - second * 1000;
    return wait >= 0 ? [{ second, wait }] : [];
  });
}

/** Ticks while the last seconds of the day or of a vote run out. A clock that is paused is quiet. */
export function useLastSeconds(day: DayClock | null | undefined, phase: Phase | undefined): void {
  const { timerEndsAt, voteDeadline, paused } = day ?? {};
  useEffect(() => {
    // A vote has its own clock, which goes on when the day's was stopped before it.
    if (phase !== 'VOTING' && (phase !== 'DAY' || paused)) return;
    const timers = ticksFor(timerRemaining({ timerEndsAt, voteDeadline }, phase, Date.now())).map(({ second, wait }) =>
      window.setTimeout(() => playTick(second), wait)
    );
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [timerEndsAt, voteDeadline, paused, phase]);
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

/** `now` belongs to something that just happened, and `scene` opens the next part of the game. */
export function soundCues(before: Moment, after: Moment): { now: SoundName | null; scene: SoundName | null } {
  const changed = after.phase !== before.phase;
  // When several things happened at once, the most important one is heard.
  const died = after.dead.some((id) => !before.dead.includes(id));
  const now = died
    ? 'death'
    : changed && after.phase === 'VOTING'
      ? 'vote'
      : after.nominationId && after.nominationId !== before.nominationId
        ? 'nomination'
        : null;
  if (!changed) return { now, scene: null };
  if (after.phase === 'NIGHT') return { now, scene: 'nightfall' };
  const wasNight = before.phase === 'NIGHT' || before.phase === 'DAWN_REVIEW';
  if (after.phase === 'DAWN_REVIEW' && wasNight) return { now, scene: 'dawn' };
  // A morning that finds someone dead has the sound of that.
  if (after.phase === 'DAY' && wasNight) return { now, scene: died ? null : 'day' };
  if (after.phase === 'ENDED') {
    const dark = ['wolf', 'lone_wolf', 'vampire', 'cult', 'draw'].includes(after.winner ?? 'draw');
    return { now, scene: dark ? 'pack' : 'win' };
  }
  return { now, scene: null };
}

/**
 * Plays the sounds of a game. Opening or reloading the page stays quiet, and so does a
 * scene that the others heard a while ago (`late`). The end of a game is heard when it
 * is seen: after the last announcement (`hold`).
 */
export function useGameSounds(moment: Moment | undefined, { hold = false, late = false } = {}): void {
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
    document.addEventListener('visibilitychange', unlock);
    return () => {
      events.forEach((name) => window.removeEventListener(name, unlock, { capture: true }));
      document.removeEventListener('visibilitychange', unlock);
    };
  }, []);

  useEffect(() => {
    const before = last.current;
    if (moment) {
      // Keep the last nomination through the gaps, so an undo does not announce it twice.
      last.current = { ...moment, nominationId: moment.nominationId ?? before?.nominationId ?? null };
    }
    let delay = 0;
    if (before && moment && !late) {
      const { now, scene } = soundCues(before, moment);
      if (now) {
        void playSound(now);
        delay = AFTER_DEATH;
      }
      if (moment.phase !== before.phase) waiting.current = scene;
    }
    // The lobby is quiet: whatever still howls belongs to a game that is gone.
    if (before && moment?.phase === 'LOBBY' && before.phase !== 'LOBBY') fadeOut(context?.currentTime ?? 0);
    if (waiting.current && !(hold && moment?.phase === 'ENDED')) {
      void playSound(waiting.current, delay);
      waiting.current = null;
    }
  }, [moment, hold, late]);
}

import { timerMs } from '../../shared/timers.js';
import { tickDay } from './day.js';
import { currentStep, isAutomatic, playerById } from './helpers.js';
import { hunterShoot } from './moderator.js';
import { advanceNightStep, confirmNight } from './night/index.js';
import type { GameState, NightState } from './types.js';

// A game that runs itself. It does what a moderator would: it calls the next role once
// the one that is awake has chosen, and opens the day when everyone has read the news.

/** Between two roles: long enough to read what a Seer has learned, or to change the pack's mind. */
const PAUSE_MS = 3000;
/** How long the news of the night stays up before the day begins. */
const DAWN_MS = 12_000;

/** When the open turn ends without whoever is still thinking. Null where the moderator decides that. */
export function turnDeadline(state: GameState): number | null {
  const openedAt = state.night?.openedAt;
  return isAutomatic(state) && openedAt ? openedAt + timerMs(state.settings, 'turn') : null;
}

/** The same for a Hunter who is aiming. */
export function shotDeadline(state: GameState): number | null {
  const aimsSince = state.pendingHunterShot?.at;
  return isAutomatic(state) && aimsSince ? aimsSince + timerMs(state.settings, 'turn') : null;
}

function tickNight(state: GameState, night: NightState, now: number): boolean {
  const step = currentStep(night);
  night.openedAt ??= now;
  const isDone = !step || step.noteOnly || step.status !== 'waiting';
  // The pack can change its mind, and then its turn is open again.
  if (isDone !== Boolean(night.doneAt)) {
    night.doneAt = isDone ? now : null;
    return true;
  }
  const next = night.doneAt ? night.doneAt + PAUSE_MS : turnDeadline(state)!;
  if (next > now) return false;
  advanceNightStep(state);
  return true;
}

/** Returns whether anything changed. */
function tickAuto(state: GameState, now: number): boolean {
  if (!isAutomatic(state)) return false;
  const { phase, night, pendingHunterShot: shot } = state;
  if (shot) {
    shot.at ??= now;
    if (shotDeadline(state)! > now) return false;
    // Someone who was removed cannot shoot any more, and nobody else should have to wait.
    return playerById(state, shot.hunterId) !== undefined && hunterShoot(state, shot.hunterId, null).ok;
  }
  if (phase === 'NIGHT' && night) return tickNight(state, night, now);
  if (phase === 'DAWN_REVIEW' && (state.sceneAt ?? 0) + DAWN_MS <= now) return confirmNight(state).ok;
  return false;
}

/** Moves the game on when one of its clocks has run out. Returns whether anything changed. */
export function tickGame(state: GameState, now = Date.now()): boolean {
  return tickAuto(state, now) || tickDay(state, now);
}

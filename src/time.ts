import type { Phase } from './api';

/** The part of a day that its clock needs. */
export interface DayClock {
  timerEndsAt?: number | null;
  remainingMs?: number;
  paused?: boolean;
  voteDeadline?: number | null;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** How long is left on the clock that is showing, or null when there is none. */
export function timerRemaining(day: DayClock | null | undefined, phase: Phase, now: number): number | null {
  if (!day) return null;
  if (phase === 'VOTING' && day.voteDeadline) return Math.max(0, day.voteDeadline - now);
  if (day.paused) return Math.max(0, day.remainingMs ?? 0);
  return day.timerEndsAt ? Math.max(0, day.timerEndsAt - now) : null;
}

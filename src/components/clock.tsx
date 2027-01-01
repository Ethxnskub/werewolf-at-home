import { useEffect, useReducer } from 'react';
import type { Language, PlayerView } from '../api';
import { pick } from '../i18n';
import { FlipCountdown } from './FlipCountdown';
import { TimerRing } from './TimerRing';
import { timerRemaining } from '../time';

// Each clock keeps its own time. When a whole screen did, it was rebuilt four
// times a second just to move one digit.

type Day = Parameters<typeof timerRemaining>[0];
type Phase = PlayerView['phase'];

/** Draws again just as the second on display runs out. `left` is the time remaining at a given moment. */
function useCountdown(left: (now: number) => number | null): number {
  const [, tick] = useReducer((count: number) => count + 1, 0);
  const now = Date.now();
  const remaining = left(now) ?? 0;
  const running = remaining > 0 && left(now + 1) !== remaining;
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(tick, (remaining % 1000) + 5);
    return () => window.clearTimeout(timer);
  });
  return remaining;
}

export function DayRing({
  day,
  phase,
  totalMs,
  compact,
  label
}: {
  day: Day;
  phase: Phase;
  totalMs?: number;
  compact?: boolean;
  label: string;
}) {
  const remaining = useCountdown((now) => timerRemaining(day, phase, now));
  return <TimerRing remainingMs={remaining} totalMs={totalMs} paused={day?.paused} compact={compact} label={label} />;
}

export function DayFlip({ day, phase, label }: { day: Day; phase: Phase; label: string }) {
  const remaining = useCountdown((now) => timerRemaining(day, phase, now));
  return <FlipCountdown remainingMs={remaining} paused={day?.paused} label={label} />;
}

/** Whole seconds until a moment, for as long as the server says it has not come. Never 0, as phones' clocks differ. */
export function useSecondsUntil(moment: number | null): number {
  return Math.max(1, Math.ceil(useCountdown((now) => Math.max(0, (moment ?? now) - now)) / 1000));
}

export function SecondsLeft({ deadline, lang }: { deadline: number; lang: Language }) {
  const seconds = Math.ceil(useCountdown((now) => Math.max(0, deadline - now)) / 1000);
  return <span className="tabular"> {pick(lang, `${seconds}s left.`, `เหลือ ${seconds} วินาที`)}</span>;
}

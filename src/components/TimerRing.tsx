import { formatClock } from '../time';

export function TimerRing({
  remainingMs,
  totalMs,
  paused = false,
  compact = false,
  label
}: {
  remainingMs: number;
  totalMs?: number;
  paused?: boolean;
  compact?: boolean;
  label?: string;
}) {
  const safeRemaining = Math.max(0, remainingMs);
  const total = Math.max(1, totalMs && totalMs > 0 ? Math.max(totalMs, safeRemaining) : Math.max(safeRemaining, 1));
  const clamped = Math.min(safeRemaining, total);
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / total);
  const urgent = safeRemaining > 0 && safeRemaining <= 10_000;
  const className = [
    'timer-ring',
    urgent ? 'timer-ring-urgent' : '',
    compact ? 'timer-ring-compact' : '',
    paused ? 'timer-ring-paused' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <span className={className} role="timer" aria-label={label} data-remaining-ms={Math.round(safeRemaining)}>
      <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <circle className="timer-ring-track" cx="24" cy="24" r={radius} />
        <circle
          className="timer-ring-progress"
          cx="24"
          cy="24"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
        />
      </svg>
      <span className="timer-ring-digits">{formatClock(safeRemaining)}</span>
    </span>
  );
}

// FlipCountdown — adapted from Moderato's FlipCountdown (21st.dev id 3809).
// Split-flap digits driven by the server's remaining time instead of an internal
// interval, styled with Nightwatch Console tokens (see glass.css).
import { useEffect, useState, type AnimationEvent } from 'react';
import { prefersReducedMotion } from './motion';
import { formatClock } from '../time';

function FlipUnit({ digit, paused }: { digit: string; paused: boolean }) {
  const [displayDigit, setDisplayDigit] = useState(digit);
  const [previousDigit, setPreviousDigit] = useState(digit);
  const [isFlipping, setIsFlipping] = useState(false);

  useEffect(() => {
    if (digit === displayDigit) return;
    if (paused || prefersReducedMotion()) {
      setDisplayDigit(digit);
      setPreviousDigit(digit);
      setIsFlipping(false);
      return;
    }
    setPreviousDigit(displayDigit);
    setDisplayDigit(digit);
    setIsFlipping(true);
  }, [digit, displayDigit, paused]);

  const handleAnimationEnd = (event: AnimationEvent<HTMLSpanElement>) => {
    if (event.animationName !== 'flip-bottom') return;
    setIsFlipping(false);
    setPreviousDigit(displayDigit);
  };

  return (
    <span className="flip-unit">
      {/* The falling flap uncovers the new top half and lands on the old bottom half */}
      <span className="flip-card flip-card__top">{displayDigit}</span>
      <span className="flip-card flip-card__bottom">{isFlipping ? previousDigit : displayDigit}</span>
      <span
        className={isFlipping ? 'flipper is-flipping' : 'flipper'}
        onAnimationEnd={handleAnimationEnd}
      >
        <span className="flip-card flipper__top">{previousDigit}</span>
        <span className="flip-card flipper__bottom">{displayDigit}</span>
      </span>
    </span>
  );
}

export function FlipCountdown({
  remainingMs,
  paused = false,
  label,
  urgentBelowMs = 10_000
}: {
  remainingMs: number;
  paused?: boolean;
  label: string;
  urgentBelowMs?: number;
}) {
  const safe = Math.max(0, remainingMs);
  const clock = formatClock(safe);
  const digits = clock.replace(':', '').split('');
  const urgent = !paused && safe > 0 && safe <= urgentBelowMs;
  const className = [
    'flip-countdown',
    paused ? 'is-paused' : '',
    urgent ? 'is-urgent' : ''
  ]
    .filter(Boolean)
    .join(' ');

  if (digits.length !== 4) {
    return (
      <div className={className} role="timer" aria-label={`${label}: ${clock}`} data-remaining-ms={Math.round(safe)}>
        <span className="flip-extra" aria-hidden="true">
          {clock}
        </span>
      </div>
    );
  }

  return (
    <div
      className={className}
      role="timer"
      aria-label={`${label}: ${clock}`}
      data-remaining-ms={Math.round(safe)}
    >
      <span className="flip-group" aria-hidden="true">
        <FlipUnit digit={digits[0]} paused={paused} />
        <FlipUnit digit={digits[1]} paused={paused} />
      </span>
      <span className="flip-sep" aria-hidden="true">
        :
      </span>
      <span className="flip-group" aria-hidden="true">
        <FlipUnit digit={digits[2]} paused={paused} />
        <FlipUnit digit={digits[3]} paused={paused} />
      </span>
    </div>
  );
}

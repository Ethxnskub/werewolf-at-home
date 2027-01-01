import type { CSSProperties } from 'react';

// Ported from 21st.dev "Step Progress" by @goosen-x (id 52834),
// pared down to a counter and a plain brass bar.

export function StepProgress({
  current,
  total,
  label,
  className
}: {
  current: number;
  total: number;
  label: string;
  className?: string;
}) {
  const safeTotal = Math.max(1, total);
  const safeCurrent = Math.min(Math.max(1, current), safeTotal);
  const percent = Math.round((safeCurrent / safeTotal) * 100);

  return (
    <div
      className={className ? `nw-step-progress ${className}` : 'nw-step-progress'}
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={safeTotal}
      aria-valuenow={safeCurrent}
      aria-valuetext={`${label} ${safeCurrent} / ${safeTotal}`}
    >
      <div className="nw-step-progress-head">
        <span className="nw-step-progress-label">{label}</span>
        <span className="nw-step-progress-count" aria-hidden="true">
          <strong>{safeCurrent}</strong> / {safeTotal}
        </span>
      </div>
      <div className="nw-step-progress-track" aria-hidden="true" style={{ '--nw-step-pct': `${percent}%` } as CSSProperties}>
        <div className="nw-step-progress-fill" />
      </div>
    </div>
  );
}

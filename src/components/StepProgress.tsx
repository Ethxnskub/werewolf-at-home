import type { CSSProperties } from 'react';

// Ported from 21st.dev "Step Progress" by @goosen-x (id 52834),
// rebuilt in the Nightwatch token set: mono counter, brass fill with moving
// stripes, glowing head marker and tabular percent.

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
  const pad = (value: number) => String(value).padStart(2, '0');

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
          <strong>{pad(safeCurrent)}</strong> / {pad(safeTotal)}
        </span>
      </div>
      <div className="nw-step-progress-row">
        <div className="nw-step-progress-track" aria-hidden="true" style={{ '--nw-step-pct': `${percent}%` } as CSSProperties}>
          <div className="nw-step-progress-fill">
            <span className="nw-step-progress-stripes" />
          </div>
          <span className="nw-step-progress-rail">
            <span className="nw-step-progress-dot" />
          </span>
        </div>
        <span className="nw-step-progress-pct" aria-hidden="true">
          {percent}%
        </span>
      </div>
    </div>
  );
}

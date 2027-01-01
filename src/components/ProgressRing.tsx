// After 21st.dev "Progress Ring Check" by @henriquegpb (id 49649): a ring that fills up,
// and a check that is drawn once it is full.

const RADIUS = 20;
const LENGTH = 2 * Math.PI * RADIUS;

export function ProgressRing({ value, total, label, size = 52 }: { value: number; total: number; label: string; size?: number }) {
  const full = total > 0 && value >= total;
  const share = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <span className="ring" data-full={full || undefined} style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <circle className="ring-track" cx="24" cy="24" r={RADIUS} />
        <circle className="ring-fill" cx="24" cy="24" r={RADIUS} strokeDasharray={LENGTH} strokeDashoffset={LENGTH * (1 - share)} />
        {full && <path className="ring-check" d="m16 24.5 5.5 5.5L32.5 19" pathLength={1} />}
      </svg>
      {!full && (
        <span className="ring-count" aria-hidden="true">
          {value}
          <span>/{total}</span>
        </span>
      )}
    </span>
  );
}

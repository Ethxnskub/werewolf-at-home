import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';

type VoteTone = 'live' | 'die';

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);
  return reduced;
}

function useCountUp(target: number, reduced: boolean) {
  const [value, setValue] = useState(target);
  const previous = useRef(target);
  useEffect(() => {
    if (reduced || previous.current === target) {
      previous.current = target;
      setValue(target);
      return;
    }
    const from = previous.current;
    previous.current = target;
    const start = performance.now();
    const duration = 420;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(from + (target - from) * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduced]);
  return value;
}

function VoteRow({
  tone,
  label,
  count,
  pct,
  width,
  leading,
  reduced
}: {
  tone: VoteTone;
  label: string;
  count: number;
  pct: number;
  width: number;
  leading: boolean;
  reduced: boolean;
}) {
  const shown = useCountUp(count, reduced);
  return (
    <li className={`vote-row is-${tone}${leading ? ' is-leading' : ''}`}>
      <span className="vote-fill" style={{ '--w': `${width}%` } as CSSProperties} aria-hidden="true" />
      <span className="vote-label">
        {label}
        {leading && (
          <span className="vote-tick" aria-hidden="true">
            <svg viewBox="0 0 256 256" fill="none" focusable="false">
              <polyline
                points="216 72 104 184 48 128"
                stroke="currentColor"
                strokeWidth="32"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        )}
      </span>
      <span className="vote-num">
        <strong className="vote-count">{shown}</strong>
        <span className="vote-pct">{pct}%</span>
      </span>
    </li>
  );
}

export function VoteBars({
  live,
  die,
  eligible,
  lang,
  voted
}: {
  live: number;
  die: number;
  eligible: number;
  lang: Language;
  voted?: number;
}) {
  const reduced = usePrefersReducedMotion();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setReady(true);
      return;
    }
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const total = Math.max(1, eligible);
  const pct = (n: number) => Math.round((n / total) * 100);
  const width = (n: number) => (ready ? pct(n) : 0);

  return (
    <div className="vote-bars-wrap">
      <ul className="vote-bars" aria-label={pick(lang, 'Vote tally', 'ผลการโหวต')}>
        <VoteRow
          tone="live"
          label={pick(lang, 'Live', 'รอดชีวิต')}
          count={live}
          pct={pct(live)}
          width={width(live)}
          leading={live > die}
          reduced={reduced}
        />
        <VoteRow
          tone="die"
          label={pick(lang, 'Die', 'ประหาร')}
          count={die}
          pct={pct(die)}
          width={width(die)}
          leading={die > live}
          reduced={reduced}
        />
      </ul>
      <p className="vote-bars-meta" role="status" aria-live="polite">
        <span>
          {pick(lang, `Live ${live}, die ${die} of ${eligible} voters`, `อยู่ ${live} ตาย ${die} จากผู้โหวต ${eligible}`)}
        </span>
        {typeof voted === 'number' && (
          <span>{pick(lang, `${voted} voted`, `โหวตแล้ว ${voted}`)}</span>
        )}
      </p>
    </div>
  );
}

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { Icon, MoonMark } from './ui';

type CurtainKind = 'night' | 'dawn' | 'day';

const PHASE_BUCKET: Record<string, CurtainKind | 'lobby' | 'ended'> = {
  LOBBY: 'lobby',
  DEALING: 'night',
  NIGHT: 'night',
  DAWN_REVIEW: 'dawn',
  DAY: 'day',
  VOTING: 'day',
  ENDED: 'ended'
};

function bucketOf(phase: string) {
  return PHASE_BUCKET[phase] ?? 'lobby';
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Full-screen wipe when the phase moves between night, dawn and day. */
export function PhaseCurtain({ phase, lang }: { phase: string; lang: Language }) {
  const previous = useRef<string | null>(null);
  const [shown, setShown] = useState<{ kind: CurtainKind; key: number } | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = phase;
    if (before === null || before === phase) return;
    const from = bucketOf(before);
    const to = bucketOf(phase);
    if (from === to || (to !== 'night' && to !== 'dawn' && to !== 'day')) {
      setShown(null);
      return;
    }
    if (prefersReducedMotion()) return;
    const next = { kind: to, key: Date.now() };
    setShown(next);
    const timer = window.setTimeout(() => {
      setShown((cur) => (cur && cur.key === next.key ? null : cur));
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (!shown) return null;
  const label =
    shown.kind === 'night'
      ? pick(lang, 'Night falls', 'ค่ำคืนมาเยือน')
      : shown.kind === 'dawn'
        ? pick(lang, 'Dawn breaks', 'รุ่งอรุณมาเยือน')
        : pick(lang, 'Day breaks', 'ฟ้าสางแล้ว');

  return (
    <div className={`curtain curtain-${shown.kind}`} key={shown.key} aria-hidden="true">
      <span className="curtain-panel curtain-panel-top" />
      <span className="curtain-panel curtain-panel-bottom" />
      <span className="curtain-emblem">
        {shown.kind === 'night' ? <MoonMark size={46} /> : <Icon name="sun" size={46} />}
        <span className="curtain-label">{label}</span>
      </span>
    </div>
  );
}

/** One-shot ember burst for the end-of-game screen, coloured by winning side. */
export function EmberBurst({ winner, count = 22 }: { winner?: string | null; count?: number }) {
  const tone =
    winner === 'village' ? 'village' : winner && (winner.startsWith('wolf') || winner.startsWith('vampire')) ? 'fang' : 'other';
  return (
    <div className={`ember-burst ember-${tone}`} aria-hidden="true">
      <span className="ember-flash" />
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="ember"
          style={
            {
              '--angle': `${(i * 137) % 360}deg`,
              '--dist': `${130 + ((i * 47) % 150)}px`,
              '--delay': `${(i * 29) % 520}ms`,
              '--size': `${4 + (i % 3) * 2}px`
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Ink ripple on primary and danger buttons, attached outside React's tree. */
export function RippleLayer() {
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const el = event.target instanceof Element ? event.target.closest('button.btn') : null;
      if (!(el instanceof HTMLButtonElement) || el.disabled) return;
      if (el.classList.contains('btn-icon') || el.classList.contains('btn-ghost')) return;
      if (prefersReducedMotion()) return;
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      const host = document.createElement('span');
      host.className = 'ripple-host';
      host.setAttribute('aria-hidden', 'true');
      host.style.left = `${rect.left}px`;
      host.style.top = `${rect.top}px`;
      host.style.width = `${rect.width}px`;
      host.style.height = `${rect.height}px`;
      host.style.borderRadius = style.borderRadius;
      host.style.color = style.color;
      host.style.setProperty('--rx', `${event.clientX - rect.left}px`);
      host.style.setProperty('--ry', `${event.clientY - rect.top}px`);
      document.body.appendChild(host);
      window.setTimeout(() => host.remove(), 700);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, []);
  return null;
}

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Language } from '../api';
import { useLatest } from '../hooks';
import { pick } from '../i18n';
import { Icon, MoonMark } from './ui';

type CurtainKind = 'night' | 'dawn' | 'day';

const CURTAIN_MS = 1500;

const PHASE_BUCKET: Record<string, CurtainKind | 'lobby' | 'dealing' | 'ended'> = {
  LOBBY: 'lobby',
  // Dealing has its own card animation; the curtain waits for the night itself.
  DEALING: 'dealing',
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

/**
 * Full-screen wipe when the phase moves between night, dawn and day. It opens with
 * the sound of the scene or not at all: not behind an announcement (`covered`), and
 * not for someone who picks up their phone in the middle of it (`late`).
 */
export function PhaseCurtain({
  phase,
  lang,
  changing = false,
  covered = false,
  late = false
}: {
  phase: string;
  lang: Language;
  /** Something is about to happen on every screen. */
  changing?: boolean;
  covered?: boolean;
  late?: boolean;
}) {
  const previous = useRef<string | null>(null);
  const [shown, setShown] = useState<{ kind: CurtainKind; key: number } | null>(null);
  const skip = useLatest(covered || late);

  useEffect(() => {
    const before = previous.current;
    previous.current = phase;
    if (before === null || before === phase) return;
    const from = bucketOf(before);
    const to = bucketOf(phase);
    if (from === to) return;
    const scene = to === 'night' || to === 'dawn' || to === 'day';
    setShown(scene && !skip.current && !prefersReducedMotion() ? { kind: to, key: Date.now() } : null);
  }, [phase, skip]);

  useEffect(() => {
    if (!shown) return;
    const timer = window.setTimeout(() => setShown(null), CURTAIN_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);

  if (changing) {
    return (
      <div className="scene-soon" aria-hidden="true">
        <MoonMark size={44} />
      </div>
    );
  }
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
        <span className="curtain-orb">{shown.kind === 'night' ? <MoonMark size={54} /> : <Icon name="sun" size={54} />}</span>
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

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { storage } from '../api';
import { pick } from '../i18n';
import { MoonMark } from './ui';
import { prefersReducedMotion } from './motion';

type VeilKind = 'boot' | 'room';
type Veil = { kind: VeilKind; key: number; label: string; code: string; exiting?: boolean };

const BOOT_MIN_MS = 1100;
const BOOT_MAX_MS = 2800;
const EXIT_MS = 320;
const ROOM_MS = 720;
const BOOT_FLAG = 'mv-veil-booted';
const ROOM_ROUTE = /^\/(join|host|watch)\/([^/]+)/;

const STARS: CSSProperties[] = Array.from({ length: 14 }, (_, i) => ({
  '--sx': `${(i * 37 + 9) % 100}%`,
  '--sy': `${(i * 53 + 6) % 88}%`,
  '--sd': `${(i * 113) % 900}ms`,
  '--ss': `${2 + (i % 3)}px`
}) as CSSProperties);

function bootSeenBefore() {
  try {
    return window.sessionStorage.getItem(BOOT_FLAG) === '1';
  } catch {
    return false;
  }
}

function markBootSeen() {
  try {
    window.sessionStorage.setItem(BOOT_FLAG, '1');
  } catch {
    // Storage is blocked: the veil simply plays on every load.
  }
}

/** Short opening veil on the first load of a session and a lighter curtain when entering a room. */
export function PreloadVeil() {
  const location = useLocation();
  const first = useRef(true);
  const lastPath = useRef(location.pathname);
  const [veil, setVeil] = useState<Veil | null>(null);

  useEffect(() => {
    const path = location.pathname;
    const changed = path !== lastPath.current;
    const boot = first.current;
    first.current = false;
    lastPath.current = path;
    if (!boot && !changed) return;
    if (prefersReducedMotion()) return;
    const match = ROOM_ROUTE.exec(path);
    if (!boot && !match) return;
    if (boot && bootSeenBefore()) return;
    const lang = storage.getLang();
    const route = match ? match[1] : '';
    const kind: VeilKind = boot ? 'boot' : 'room';
    const label = boot
      ? pick(lang, 'Preparing the village', 'กำลังเตรียมหมู่บ้าน')
      : route === 'host'
        ? pick(lang, 'Opening the console', 'กำลังเปิดคอนโซล')
        : pick(lang, 'Entering the room', 'กำลังเข้าห้อง');
    const next: Veil = { kind, key: Date.now(), label, code: match ? match[2] : '' };
    setVeil(next);

    const clear = () => setVeil((cur) => (cur && cur.key === next.key ? null : cur));
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => {
      timers.push(window.setTimeout(fn, ms));
    };

    if (kind === 'room') {
      later(clear, ROOM_MS);
      return () => timers.forEach((id) => window.clearTimeout(id));
    }

    markBootSeen();
    let exited = false;
    let ready = false;
    let minElapsed = false;
    const exit = () => {
      if (exited) return;
      exited = true;
      setVeil((cur) => (cur && cur.key === next.key ? { ...cur, exiting: true } : cur));
      later(clear, EXIT_MS);
    };
    const tryExit = () => {
      if (ready && minElapsed) exit();
    };

    const fonts = document.fonts ? document.fonts.ready : Promise.resolve();
    const loaded =
      document.readyState === 'complete'
        ? Promise.resolve()
        : new Promise<void>((resolve) => window.addEventListener('load', () => resolve(), { once: true }));
    Promise.all([fonts, loaded])
      .then(() => {
        ready = true;
        tryExit();
      })
      .catch(() => {
        ready = true;
        tryExit();
      });
    later(() => {
      minElapsed = true;
      tryExit();
    }, BOOT_MIN_MS);
    later(exit, BOOT_MAX_MS);

    // Boot timers are intentionally kept on cleanup: StrictMode re-runs the effect
    // after mount and the second pass returns early, so these still lift the veil.
  }, [location.pathname]);

  const wasOpen = useRef(false);
  useEffect(() => {
    const body = document.body;
    if (veil) {
      wasOpen.current = true;
      body.classList.add('veil-open');
      body.classList.remove('veil-reveal');
      return () => body.classList.remove('veil-open');
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    body.classList.remove('veil-open');
    body.classList.add('veil-reveal');
    const id = window.setTimeout(() => body.classList.remove('veil-reveal'), 320);
    return () => window.clearTimeout(id);
  }, [veil]);

  if (!veil) return null;

  return createPortal(
    <div
      className={`preload-veil preload-${veil.kind}${veil.exiting ? ' preload-exit' : ''}`}
      key={veil.key}
      aria-hidden="true"
    >
      <span className="preload-glow" />
      {veil.kind === 'boot' && (
        <span className="preload-stars">
          {STARS.map((style, i) => (
            <i key={i} style={style} />
          ))}
        </span>
      )}
      <div className="preload-core">
        <span className="preload-emblem">
          <span className="preload-orbit" />
          <span className="preload-orbit preload-orbit-2" />
          <MoonMark size={veil.kind === 'boot' ? 42 : 30} />
        </span>
        {veil.kind === 'boot' && <span className="preload-brand">Moonlit Village</span>}
        <span className="preload-label">
          {veil.label}
          {veil.code ? <span className="preload-code tabular"> · {veil.code}</span> : null}
        </span>
        <span className="preload-track">
          <span className="preload-fill" />
        </span>
      </div>
    </div>,
    document.body
  );
}

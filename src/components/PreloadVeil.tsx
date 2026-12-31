import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { storage } from '../api';
import { pick } from '../i18n';
import { preloadImage } from '../preload';
import { MoonMark } from './ui';
import { prefersReducedMotion } from './motion';

type RoomVeil = { key: number; label: string; code: string; leaving: boolean };

const BOOT_MIN_MS = 500;
const BOOT_MAX_MS = 2500;
const ROOM_HOLD_MS = 340;
// Both match the fade-out in the stylesheets.
const BOOT_EXIT_MS = 280;
const ROOM_EXIT_MS = 240;
const BOOT_FLAG = 'mv-veil-booted';
const ROOM_ROUTE = /^\/(join|host|watch)\/([^/]+)/;
const LANDING_ROUTE = /^\/(join\/?)?$/;
const LANDING_ART = [
  '/generated/dusk-village.jpg',
  '/cards/role-villager.jpg',
  '/cards/role-seer.jpg',
  '/cards/role-werewolf.jpg',
  '/cards/role-witch.jpg',
  '/cards/role-hunter.jpg'
];

function bootSeenBefore() {
  try {
    const seen = window.sessionStorage.getItem(BOOT_FLAG) === '1';
    window.sessionStorage.setItem(BOOT_FLAG, '1');
    return seen;
  } catch {
    return false;
  }
}

/** While covered, entrances wait, so they play when the page is actually visible. */
function cover(covered: boolean) {
  document.body.classList.toggle('veil-open', covered);
}

/**
 * Lifts the loading screen that index.html shows before any script has arrived.
 * Its bar follows what has really loaded.
 */
function useBootScreen(path: string) {
  const started = useRef(false);
  useEffect(() => {
    // StrictMode runs this twice; the loading screen only leaves once.
    if (started.current) return;
    started.current = true;
    const screen = document.getElementById('boot');
    if (!screen) {
      cover(false);
      return;
    }
    const quick = bootSeenBefore() || prefersReducedMotion();
    const tasks: Array<Promise<unknown>> = [document.fonts?.ready ?? Promise.resolve()];
    if (!quick && LANDING_ROUTE.test(path)) tasks.push(...LANDING_ART.map(preloadImage));
    let done = 0;
    for (const task of tasks) {
      void task.finally(() => {
        done += 1;
        screen.style.setProperty('--boot-progress', String(0.3 + (0.7 * done) / tasks.length));
      });
    }
    const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));
    const ready = quick ? Promise.resolve() : Promise.all([...tasks, wait(BOOT_MIN_MS)]);
    void Promise.race([ready, wait(BOOT_MAX_MS)]).then(async () => {
      screen.classList.add('is-leaving');
      cover(false);
      await wait(BOOT_EXIT_MS);
      screen.remove();
    });
  }, [path]);
}

/** The opening screen on load, and a lighter curtain when entering a room. */
export function PreloadVeil() {
  const { pathname } = useLocation();
  const lastPath = useRef(pathname);
  const [veil, setVeil] = useState<RoomVeil | null>(null);
  useBootScreen(pathname);

  // Before paint, so the new page is never seen ahead of its curtain.
  useLayoutEffect(() => {
    if (pathname === lastPath.current) return;
    lastPath.current = pathname;
    const match = ROOM_ROUTE.exec(pathname);
    // The loading screen still covers the page when a saved seat redirects straight away.
    if (!match || prefersReducedMotion() || document.getElementById('boot')) return;
    const lang = storage.getLang();
    const label =
      match[1] === 'host' ? pick(lang, 'Opening the console', 'กำลังเปิดคอนโซล') : pick(lang, 'Entering the room', 'กำลังเข้าห้อง');
    setVeil({ key: Date.now(), label, code: match[2]!, leaving: false });
  }, [pathname]);

  const key = veil?.key;
  const leaving = veil?.leaving ?? false;
  useEffect(() => {
    if (key === undefined) return;
    if (leaving) {
      const timer = window.setTimeout(() => setVeil(null), ROOM_EXIT_MS);
      return () => window.clearTimeout(timer);
    }
    cover(true);
    const timer = window.setTimeout(() => setVeil((cur) => cur && { ...cur, leaving: true }), ROOM_HOLD_MS);
    return () => {
      window.clearTimeout(timer);
      cover(false);
    };
  }, [key, leaving]);

  if (!veil) return null;
  return createPortal(
    <div className={`room-veil${veil.leaving ? ' is-leaving' : ''}`} key={veil.key} aria-hidden="true">
      <div className="room-veil-core">
        <span className="room-veil-emblem">
          <span className="room-veil-orbit" />
          <MoonMark size={30} />
        </span>
        <span className="room-veil-label">
          {veil.label}
          <span className="room-veil-code tabular"> · {veil.code}</span>
        </span>
      </div>
    </div>,
    document.body
  );
}

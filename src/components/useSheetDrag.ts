import { useEffect, useLayoutEffect, type RefObject } from 'react';
import { useLatest } from '../hooks';

// After 21st.dev "Adaptive Sheet" by @adit-firdaus: the sheet follows the finger,
// resists where it cannot go, and decides by distance and by speed when it is let go.

/** Phones, where a window is a sheet. The same width as in dialogs.css. */
const SHEET = '(max-width: 640px)';
/** A finger that moved less than this may still be a tap. */
const SLOP = 8;
/** Pulled down by this much of its height, a sheet closes. */
const CLOSE_RATIO = 0.35;
/** Or this fast, in pixels per millisecond, however short the way was. */
const FLICK = 0.5;
/** How far a flick would have carried on, in milliseconds. */
const CARRY_MS = 120;

const resist = (way: number) => Math.sign(way) * 28 * Math.log1p(Math.abs(way) / 40);

/** Whether a sheet closes that is let go `way` pixels down, at this speed. */
export function letsGo(way: number, speed: number, height: number): boolean {
  return way > 0 && (speed > FLICK || way + speed * CARRY_MS > height * CLOSE_RATIO);
}

/** What scrolls under the finger, if anything does. */
function scrollerOf(element: Element, panel: Element): Element | null {
  for (let at: Element | null = element; at && at !== panel; at = at.parentElement) {
    if (at.scrollHeight > at.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
}

/** Lets a finger pull the sheet down to close it. Does nothing where the window is not a sheet. */
export function useSheetDrag(
  panelRef: RefObject<HTMLElement>,
  { open, canClose, onClose }: { open: boolean; canClose: boolean; onClose: () => void }
): void {
  const latest = useLatest({ canClose, onClose });

  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel || !window.matchMedia(SHEET).matches) return;
    let touch: { x: number; y: number; scroller: Element | null } | null = null;
    let dragging = false;
    let way = 0;
    let speed = 0;
    let before = { y: 0, at: 0 };

    const settle = () => {
      touch = null;
      dragging = false;
      panel.style.transition = '';
      panel.style.transform = '';
    };
    const onStart = (event: TouchEvent) => {
      const target = event.target as Element;
      // A second finger, or one that wants to write, is no pull.
      if (event.touches.length > 1 || target.closest('input, textarea, select')) return settle();
      const { clientX: x, clientY: y } = event.touches[0]!;
      touch = { x, y, scroller: scrollerOf(target, panel) };
      way = 0;
      speed = 0;
    };
    const onMove = (event: TouchEvent) => {
      if (!touch) return;
      const { clientX: x, clientY: y } = event.touches[0]!;
      if (!dragging) {
        const down = y - touch.y;
        if (Math.max(Math.abs(down), Math.abs(x - touch.x)) < SLOP) return;
        // Sideways, upwards, or back to the top of a list: that is for the page inside.
        if (down < Math.abs(x - touch.x) || (touch.scroller?.scrollTop ?? 0) > 0 || !event.cancelable) {
          touch = null;
          return;
        }
        dragging = true;
        touch.y = y;
        before = { y, at: event.timeStamp };
        panel.style.transition = 'none';
      }
      event.preventDefault();
      way = y - touch.y;
      const passed = event.timeStamp - before.at;
      if (passed > 0) speed = 0.7 * ((y - before.y) / passed) + 0.3 * speed;
      before = { y, at: event.timeStamp };
      panel.style.transform = `translateY(${way > 0 && latest.current.canClose ? way : resist(way)}px)`;
    };
    const onEnd = (event: TouchEvent) => {
      if (!dragging) return;
      // Held still at the end, it was no flick.
      if (event.timeStamp - before.at > 80) speed = 0;
      const { canClose: may, onClose: close } = latest.current;
      if (!may || !letsGo(way, speed, panel.offsetHeight)) return settle();
      // It stays where the finger left it, and leaves from there once the window closes.
      touch = null;
      dragging = false;
      close();
    };
    panel.addEventListener('touchstart', onStart, { passive: true });
    panel.addEventListener('touchmove', onMove, { passive: false });
    panel.addEventListener('touchend', onEnd);
    panel.addEventListener('touchcancel', settle);
    return () => {
      panel.removeEventListener('touchstart', onStart);
      panel.removeEventListener('touchmove', onMove);
      panel.removeEventListener('touchend', onEnd);
      panel.removeEventListener('touchcancel', settle);
    };
  }, [open, panelRef, latest]);

  // The way out starts from under the finger: the class that moves the sheet away is already there.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (open || !panel) return;
    panel.style.transition = '';
    panel.style.transform = '';
  }, [open, panelRef]);
}

/** Tells the overlay how much of the screen the keyboard covers, as `--keyboard`. */
export function useKeyboardRoom(overlayRef: RefObject<HTMLElement>, open: boolean): void {
  useEffect(() => {
    const view = window.visualViewport;
    const overlay = overlayRef.current;
    if (!open || !view || !overlay) return;
    const measure = () => {
      // Zoomed in, the visible part is smaller without any keyboard.
      const covered = view.scale > 1.01 ? 0 : window.innerHeight - view.height - view.offsetTop;
      overlay.style.setProperty('--keyboard', `${Math.max(0, Math.round(covered))}px`);
    };
    measure();
    view.addEventListener('resize', measure);
    view.addEventListener('scroll', measure);
    return () => {
      view.removeEventListener('resize', measure);
      view.removeEventListener('scroll', measure);
    };
  }, [open, overlayRef]);
}

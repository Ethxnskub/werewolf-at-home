import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useLatest } from '../hooks';
import { prefersReducedMotion } from './motion';

// After 21st.dev "Reorder List" by @ddoemonn (id 23550): a handle that follows a finger, a mouse
// or the arrow keys, while the others make room. Theirs runs on Motion and in one column; this
// one moves the items itself, in any grid, and scrolls the page along.

/** Less than this is a tap and not a drag. */
const SLOP = 6;
/** How near the edge of the screen the page starts to scroll along. The tab bar is at the bottom. */
const EDGE = { top: 90, bottom: 130 };
const SCROLL_STEP = 11;

interface Slot {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Drag {
  id: string;
  from: number;
  to: number;
  pointerId: number;
  /** Where the finger went down and where it is now, on the page and not on the screen. */
  start: { x: number; y: number };
  now: { x: number; y: number };
  screenY: number;
  items: HTMLElement[];
  slots: Slot[];
  moving: boolean;
  frame: number;
}

/**
 * Lets people put the items of a list in another order. `ids` are the items as they are
 * shown, `onMove` takes one out and puts it in another place, and `onTap` is for a handle
 * that was only pressed.
 */
export function useReorder(ids: string[], onMove: (from: number, to: number) => void, onTap: (id: string) => void) {
  const listRef = useRef<HTMLUListElement>(null);
  const drag = useRef<Drag | null>(null);
  /** When a finger or mouse was last lifted. The click that may follow has been dealt with by then. */
  const lifted = useRef(-Infinity);
  /** What was let go a moment ago, and where on the page that was. */
  const landed = useRef<{ id: string; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const latestMove = useLatest(onMove);
  const order = ids.join();

  const stop = useCallback(() => {
    const current = drag.current;
    drag.current = null;
    if (!current) return;
    window.cancelAnimationFrame(current.frame);
    for (const item of current.items) item.style.transform = '';
    setDragging(null);
  }, []);

  /** Puts the item under the finger, finds the place nearest to it, and moves the others aside. */
  const place = useCallback((current: Drag) => {
    const { from, slots, items, start, now } = current;
    const own = slots[from]!;
    const [dx, dy] = [now.x - start.x, now.y - start.y];
    const distance = (slot: Slot) =>
      Math.hypot(slot.x + slot.width / 2 - (own.x + own.width / 2 + dx), slot.y + slot.height / 2 - (own.y + own.height / 2 + dy));
    let to = from;
    slots.forEach((slot, index) => {
      if (distance(slot) < distance(slots[to]!)) to = index;
    });
    current.to = to;
    items.forEach((item, index) => {
      if (index === from) {
        item.style.transform = `translate(${dx}px, ${dy}px)`;
        return;
      }
      const next = index > from && index <= to ? index - 1 : index < from && index >= to ? index + 1 : index;
      const [here, there] = [slots[index]!, slots[next]!];
      item.style.transform = next === index ? '' : `translate(${there.x - here.x}px, ${there.y - here.y}px)`;
    });
  }, []);

  const scrollAlong = useCallback(() => {
    const current = drag.current;
    if (!current) return;
    const up = EDGE.top - current.screenY;
    const down = current.screenY - (window.innerHeight - EDGE.bottom);
    const step = up > 0 ? -Math.min(1, up / 60) * SCROLL_STEP : down > 0 ? Math.min(1, down / 60) * SCROLL_STEP : 0;
    if (step) {
      const before = window.scrollY;
      window.scrollBy(0, step);
      current.now.y += window.scrollY - before;
      place(current);
    }
    current.frame = window.requestAnimationFrame(scrollAlong);
  }, [place]);

  // Someone came or left in the middle of it: the places are not where they were.
  useEffect(() => stop, [order, stop]);

  useEffect(() => {
    if (!dragging) return;
    const cancel = (event: globalThis.KeyboardEvent) => event.key === 'Escape' && stop();
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [dragging, stop]);

  // It glides from the finger into its new place.
  useLayoutEffect(() => {
    const last = landed.current;
    landed.current = null;
    const item = last && listRef.current?.children[ids.indexOf(last.id)];
    if (!item || prefersReducedMotion()) return;
    const box = item.getBoundingClientRect();
    item.animate([{ transform: `translate(${last.x - box.left}px, ${last.y - box.top - window.scrollY}px)`, zIndex: 5 }, { transform: 'none', zIndex: 5 }], {
      duration: 200,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
    });
  });

  /** For the handle of one item. */
  const handleProps = (id: string) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      const list = listRef.current;
      const from = ids.indexOf(id);
      if (!list || from < 0 || event.button !== 0 || !event.isPrimary || drag.current) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      const items = [...list.children] as HTMLElement[];
      const at = { x: event.clientX, y: event.clientY + window.scrollY };
      drag.current = {
        id,
        from,
        to: from,
        pointerId: event.pointerId,
        start: at,
        now: { ...at },
        screenY: event.clientY,
        items,
        slots: items.map((item) => {
          const { left, top, width, height } = item.getBoundingClientRect();
          return { x: left, y: top + window.scrollY, width, height };
        }),
        moving: false,
        frame: 0
      };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const current = drag.current;
      if (!current || current.pointerId !== event.pointerId) return;
      current.now = { x: event.clientX, y: event.clientY + window.scrollY };
      current.screenY = event.clientY;
      if (!current.moving) {
        if (Math.hypot(current.now.x - current.start.x, current.now.y - current.start.y) < SLOP) return;
        current.moving = true;
        setDragging(id);
        navigator.vibrate?.(8);
        current.frame = window.requestAnimationFrame(scrollAlong);
      }
      place(current);
    },
    onPointerUp: (event: PointerEvent) => {
      const current = drag.current;
      if (!current) return;
      lifted.current = event.timeStamp;
      // Not left to the click: browsers keep that back when a tap soon follows a drag.
      if (!current.moving) onTap(id);
      else {
        const box = current.items[current.from]!.getBoundingClientRect();
        landed.current = { id, x: box.left, y: box.top + window.scrollY };
      }
      stop();
      if (current.to !== current.from) latestMove.current(current.from, current.to);
    },
    onPointerCancel: stop,
    /** From a keyboard or a screen reader. */
    onClick: (event: MouseEvent) => {
      if (event.timeStamp - lifted.current > 700) onTap(id);
    },
    onKeyDown: (event: KeyboardEvent) => {
      const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
      const from = ids.indexOf(id);
      if (!step || from < 0) return;
      event.preventDefault();
      if (from + step >= 0 && from + step < ids.length) latestMove.current(from, from + step);
    }
  });

  return { listRef, dragging, handleProps };
}

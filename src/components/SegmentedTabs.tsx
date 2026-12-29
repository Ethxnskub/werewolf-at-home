import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent
} from 'react';

// Ported from 21st.dev "Segmented Tabs" by @micka_design (MIT).
// Rebuilt on ARIA tabs + CSS transitions instead of Base UI tabs and framer-motion.

type Rect = { left: number; top: number; width: number; height: number };

export type SegmentedTabItem<T extends string> = { value: T; label: string };

type SegmentedTabsProps<T extends string> = {
  items: ReadonlyArray<SegmentedTabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  idPrefix: string;
  className?: string;
};

const isBrowser = typeof window !== 'undefined';
const useIsomorphicLayoutEffect = isBrowser ? useLayoutEffect : useEffect;

function sameRect(a: Rect | undefined, b: Rect | undefined) {
  return !!a && !!b && a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  label,
  idPrefix,
  className
}: SegmentedTabsProps<T>) {
  const listRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [rects, setRects] = useState<Rect[]>([]);
  const [hovered, setHovered] = useState<number | null>(null);
  const key = items.map((item) => item.value).join('\u0001');
  const count = items.length;

  const measure = useCallback(() => {
    const list = listRef.current;
    if (!list) return;
    const base = list.getBoundingClientRect();
    const next: Rect[] = [];
    for (let i = 0; i < count; i += 1) {
      const el = tabRefs.current[i];
      if (!el) return;
      const rect = el.getBoundingClientRect();
      next.push({
        left: rect.left - base.left - list.clientLeft,
        top: rect.top - base.top - list.clientTop,
        width: rect.width,
        height: rect.height
      });
    }
    setRects((prev) => (prev.length === next.length && next.every((rect, i) => sameRect(prev[i], rect)) ? prev : next));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, key]);

  useIsomorphicLayoutEffect(() => {
    measure();
  }, [measure, value]);

  useEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    for (const el of tabRefs.current) if (el) observer.observe(el);
    void document.fonts?.ready.then(measure);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure]);

  const selectedIndex = items.findIndex((item) => item.value === value);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (count === 0) return;
    let next = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (selectedIndex + 1) % count;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (selectedIndex - 1 + count) % count;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = count - 1;
    if (next < 0) return;
    event.preventDefault();
    onChange(items[next].value);
    tabRefs.current[next]?.focus();
  };

  const activeRect = rects[selectedIndex];
  const hoverRect = hovered !== null && hovered !== selectedIndex ? rects[hovered] : undefined;

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      className={`nw-seg${className ? ` ${className}` : ''}`}
      onKeyDown={onKeyDown}
      onPointerLeave={() => setHovered(null)}
    >
      {hoverRect ? (
        <span
          aria-hidden="true"
          className="nw-seg-hover"
          style={{
            width: hoverRect.width,
            height: hoverRect.height,
            transform: `translate(${hoverRect.left}px, ${hoverRect.top}px)`
          }}
        />
      ) : null}
      {activeRect ? (
        <span
          aria-hidden="true"
          className="nw-seg-thumb"
          style={{
            width: activeRect.width,
            height: activeRect.height,
            transform: `translate(${activeRect.left}px, ${activeRect.top}px)`
          }}
        />
      ) : null}
      {items.map((item, i) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${item.value}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${item.value}`}
            tabIndex={selected ? 0 : -1}
            className="nw-seg-item"
            onClick={() => {
              if (!selected) onChange(item.value);
            }}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse') setHovered(i);
            }}
          >
            <span className="nw-seg-label" data-label={item.label}>
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

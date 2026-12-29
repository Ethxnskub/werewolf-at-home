import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Icon, type IconName } from './ui';

// Ported from 21st.dev "Toast" by @cnippet-dev (id 24297), rebuilt without Base UI
// in the Nightwatch token set: stacked viewport, status icons, actions, auto-dismiss.

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export type ToastAction = {
  label: string;
  onClick: () => void;
};

export type ToastOptions = {
  key?: string;
  title: string;
  description?: string;
  variant?: ToastVariant;
  action?: ToastAction;
  duration?: number;
};

type ToastItem = {
  id: number;
  key?: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  action?: ToastAction;
  duration: number;
  leaving: boolean;
};

const MAX_VISIBLE = 3;
const DEFAULT_DURATION = 5000;
const LEAVE_MS = 180;

let seq = 0;
let items: ToastItem[] = [];
const listeners = new Set<() => void>();
const removalTimers = new Map<number, number>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return items;
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function cancelRemoval(id: number) {
  const timer = removalTimers.get(id);
  if (timer) clearTimeout(timer);
  removalTimers.delete(id);
}

function remove(id: number) {
  cancelRemoval(id);
  const next = items.filter((item) => item.id !== id);
  if (next.length === items.length) return;
  items = next;
  emit();
}

function dismiss(id: number) {
  const target = items.find((item) => item.id === id);
  if (!target || target.leaving) return;
  items = items.map((item) => (item.id === id ? { ...item, leaving: true } : item));
  emit();
  removalTimers.set(
    id,
    setTimeout(() => remove(id), prefersReducedMotion() ? 0 : LEAVE_MS) as unknown as number
  );
}

function add(options: ToastOptions): number {
  const id = ++seq;
  const item: ToastItem = {
    id,
    key: options.key,
    title: options.title,
    description: options.description,
    variant: options.variant ?? 'info',
    action: options.action,
    duration: options.duration ?? DEFAULT_DURATION,
    leaving: false
  };
  const kept = items.filter((existing) => {
    const sameKey = options.key !== undefined && existing.key === options.key;
    if (sameKey) cancelRemoval(existing.id);
    return !sameKey;
  });
  const overflow = kept.slice(0, Math.max(0, kept.length - (MAX_VISIBLE - 1)));
  overflow.forEach((old) => cancelRemoval(old.id));
  items = [...kept.slice(overflow.length), item];
  emit();
  return id;
}

export const toast = {
  add,
  dismiss,
  dismissKey: (key: string) => {
    items.filter((item) => item.key === key).forEach((item) => dismiss(item.id));
  },
  clear: () => {
    removalTimers.forEach((timer) => clearTimeout(timer));
    removalTimers.clear();
    if (items.length === 0) return;
    items = [];
    emit();
  },
  success: (title: string, options: Omit<ToastOptions, 'title' | 'variant'> = {}) =>
    add({ ...options, title, variant: 'success' }),
  error: (title: string, options: Omit<ToastOptions, 'title' | 'variant'> = {}) =>
    add({ ...options, title, variant: 'error' }),
  info: (title: string, options: Omit<ToastOptions, 'title' | 'variant'> = {}) =>
    add({ ...options, title, variant: 'info' }),
  warning: (title: string, options: Omit<ToastOptions, 'title' | 'variant'> = {}) =>
    add({ ...options, title, variant: 'warning' })
};

const ICON_BY_VARIANT: Record<ToastVariant, IconName> = {
  success: 'check',
  error: 'alert',
  info: 'info',
  warning: 'warning'
};

export function ToastViewport({ closeLabel = 'Dismiss notification' }: { closeLabel?: string }) {
  const toasts = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const [expanded, setExpanded] = useState(false);

  useEffect(
    () => () => {
      toast.clear();
    },
    []
  );

  if (toasts.length === 0) return null;

  return (
    <div
      className="nw-toast-viewport"
      aria-live="polite"
      aria-relevant="additions text"
      onPointerEnter={() => setExpanded(true)}
      onPointerLeave={() => setExpanded(false)}
      onFocus={() => setExpanded(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setExpanded(false);
      }}
    >
      <div className={expanded ? 'nw-toast-stack is-expanded' : 'nw-toast-stack'}>
        {toasts.map((item, index) => (
          <ToastCard
            key={item.id}
            item={item}
            stackIndex={toasts.length - 1 - index}
            closeLabel={closeLabel}
          />
        ))}
      </div>
    </div>
  );
}

function ToastCard({
  item,
  stackIndex,
  closeLabel
}: {
  item: ToastItem;
  stackIndex: number;
  closeLabel: string;
}) {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(item.duration);

  useEffect(() => {
    if (!item.duration || paused || item.leaving) return;
    const started = Date.now();
    const timer = window.setTimeout(() => dismiss(item.id), remainingRef.current);
    return () => {
      window.clearTimeout(timer);
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - started));
    };
  }, [item.duration, item.id, item.leaving, paused]);

  return (
    <div
      className={`nw-toast nw-toast--${item.variant}${item.leaving ? ' is-leaving' : ''}`}
      role={item.variant === 'error' ? 'alert' : 'status'}
      style={{ '--nw-toast-i': stackIndex } as CSSProperties}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPaused(false);
      }}
    >
      <span className="nw-toast-icon" aria-hidden="true">
        <Icon name={ICON_BY_VARIANT[item.variant]} size={16} />
      </span>
      <div className="nw-toast-body">
        <p className="nw-toast-title">{item.title}</p>
        {item.description && <p className="nw-toast-desc">{item.description}</p>}
        {item.action && (
          <button
            type="button"
            className="nw-toast-action"
            onClick={() => {
              item.action?.onClick();
              dismiss(item.id);
            }}
          >
            {item.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        className="nw-toast-close"
        aria-label={closeLabel}
        onClick={() => dismiss(item.id)}
      >
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}

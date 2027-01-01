import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject
} from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './ui';
import { prefersReducedMotion } from './motion';
import { useKeyboardRoom, useSheetDrag } from './useSheetDrag';

// Ported from 21st.dev "Modal" by @ddoemonn (MIT). Motion runs on CSS tokens instead of framer-motion.

const FOCUSABLE = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  "input:not([disabled]):not([type='hidden'])",
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'summary',
  "[contenteditable='true']",
  "[tabindex]:not([tabindex='-1'])"
].join(',');

function focusableWithin(root: HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) =>
      el.tabIndex !== -1 &&
      !el.hasAttribute('inert') &&
      el.getAttribute('aria-hidden') !== 'true' &&
      el.getClientRects().length > 0
  );
}

/** The longest way out, which is that of a sheet. */
const EXIT_MS = 220;
const isBrowser = typeof window !== 'undefined';
const useIsomorphicLayoutEffect = isBrowser ? useLayoutEffect : useEffect;

let scrollLockCount = 0;
let releaseScrollLock: (() => void) | null = null;

function lockDocumentScroll() {
  scrollLockCount += 1;
  if (scrollLockCount > 1) return;
  const body = document.body;
  const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
  const previousOverflow = body.style.overflow;
  const previousPadding = body.style.paddingRight;
  const computedPadding = Number.parseFloat(window.getComputedStyle(body).paddingRight);
  body.style.overflow = 'hidden';
  if (scrollbarWidth > 0) {
    body.style.paddingRight = `${(Number.isFinite(computedPadding) ? computedPadding : 0) + scrollbarWidth}px`;
  }
  releaseScrollLock = () => {
    body.style.overflow = previousOverflow;
    body.style.paddingRight = previousPadding;
  };
}

function unlockDocumentScroll() {
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount > 0) return;
  releaseScrollLock?.();
  releaseScrollLock = null;
}

const escapeStack: object[] = [];

function useModal({
  open,
  onClose,
  closeOnEscape = true,
  closeOnBackdrop = true,
  lockScroll = true,
  initialFocusRef,
  container
}: {
  open: boolean;
  onClose: () => void;
  closeOnEscape?: boolean;
  closeOnBackdrop?: boolean;
  lockScroll?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  container?: HTMLElement | null;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pointerDownOutside = useRef(false);
  const nextId = useId();
  const titleId = `${nextId}-title`;
  const descriptionId = `${nextId}-description`;
  const latest = useRef({ onClose, closeOnEscape, closeOnBackdrop, initialFocusRef });
  latest.current = { onClose, closeOnEscape, closeOnBackdrop, initialFocusRef };

  const close = useCallback(() => latest.current.onClose(), []);

  useEffect(() => {
    setTarget(container === undefined ? document.body : container);
  }, [container]);

  useIsomorphicLayoutEffect(() => {
    if (!open || !lockScroll) return;
    lockDocumentScroll();
    return () => unlockDocumentScroll();
  }, [open, lockScroll]);

  useEffect(() => {
    if (!open || !target) return;
    const overlay = overlayRef.current;
    const parent = overlay?.parentElement;
    if (!overlay || !parent) return;
    const restored: Array<[Element, string | null]> = [];
    for (const child of Array.from(parent.children)) {
      if (child === overlay) continue;
      restored.push([child, child.getAttribute('inert')]);
      child.setAttribute('inert', '');
      child.setAttribute('data-nw-behind', '');
    }
    return () => {
      for (const [child, previous] of restored) {
        if (previous === null) child.removeAttribute('inert');
        else child.setAttribute('inert', previous);
        child.removeAttribute('data-nw-behind');
      }
    };
  }, [open, target]);

  useEffect(() => {
    if (!open) return;
    const token = {};
    escapeStack.push(token);
    const canLeave = () => escapeStack[escapeStack.length - 1] === token && latest.current.closeOnEscape;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !canLeave()) return;
      event.preventDefault();
      event.stopPropagation();
      latest.current.onClose();
    };
    // On a phone the back button is how people close things. A room stays where it is (useBackGuard).
    const onBack = () => {
      if (canLeave()) latest.current.onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('popstate', onBack);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('popstate', onBack);
      const index = escapeStack.indexOf(token);
      if (index > -1) escapeStack.splice(index, 1);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !target) return;
    const panel = panelRef.current;
    const onFocusIn = (event: FocusEvent) => {
      const element = event.target;
      if (!panel || !(element instanceof Node) || panel.contains(element)) return;
      panel.focus({ preventScroll: true });
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, [open, target]);

  useEffect(() => {
    if (!open || !target) return;
    const panel = panelRef.current;
    if (!panel) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = latest.current.initialFocusRef?.current ?? focusableWithin(panel)[0] ?? panel;
    first.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open, target]);

  const onPanelKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const focusables = focusableWithin(panel);
    if (focusables.length === 0) {
      event.preventDefault();
      panel.focus({ preventScroll: true });
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus({ preventScroll: true });
      return;
    }
    if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus({ preventScroll: true });
    }
  }, []);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    pointerDownOutside.current = !(panel && panel.contains(event.target as Node));
  }, []);

  const onClick = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    if (!latest.current.closeOnBackdrop) return;
    if (panel?.contains(event.target as Node)) return;
    if (!pointerDownOutside.current) return;
    pointerDownOutside.current = false;
    latest.current.onClose();
  }, []);

  return {
    target,
    titleId,
    descriptionId,
    overlayProps: { ref: overlayRef, onPointerDown, onClick },
    panelProps: {
      ref: panelRef,
      role: 'dialog' as const,
      'aria-modal': true,
      'aria-labelledby': titleId,
      tabIndex: -1,
      onKeyDown: onPanelKeyDown
    },
    close
  };
}

type ModalProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  closeLabel?: string;
  showClose?: boolean;
  closeOnEscape?: boolean;
  closeOnBackdrop?: boolean;
  lockScroll?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  container?: HTMLElement | null;
  maxWidth?: number | string;
  maxHeight?: string;
  className?: string;
  bodyClassName?: string;
  /** Stays in the middle on phones too, for an announcement. Everything else is a sheet there. */
  centered?: boolean;
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  closeLabel = 'Close dialog',
  showClose = true,
  closeOnEscape = true,
  closeOnBackdrop = true,
  lockScroll = true,
  initialFocusRef,
  container,
  maxWidth = 440,
  maxHeight = 'min(78vh, 620px)',
  className,
  bodyClassName,
  centered = false
}: ModalProps) {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    if (!mounted) return;
    if (prefersReducedMotion()) {
      setMounted(false);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [open, mounted]);

  const shown = open && mounted;
  const { target, titleId, descriptionId, overlayProps, panelProps, close } = useModal({
    open: shown,
    onClose,
    closeOnEscape,
    closeOnBackdrop,
    lockScroll: lockScroll && mounted,
    initialFocusRef,
    container
  });
  const here = shown && target !== null;
  useSheetDrag(panelProps.ref, { open: here && !centered, canClose: closeOnEscape, onClose });
  useKeyboardRoom(overlayProps.ref, here);

  if (!target || !mounted) return null;

  return createPortal(
    <div
      {...overlayProps}
      className={`nw-modal-overlay${open ? ' is-open' : ' is-closing'}`}
      data-state={open ? 'open' : 'closed'}
      data-sheet={!centered || undefined}
    >
      <div className="nw-modal-scrim" aria-hidden="true" />
      <div
        {...panelProps}
        aria-describedby={description ? descriptionId : undefined}
        style={{ '--modal-width': typeof maxWidth === 'number' ? `${maxWidth}px` : maxWidth, '--modal-height': maxHeight } as CSSProperties}
        className={`nw-modal-panel${className ? ` ${className}` : ''}`}
      >
        {/* Bright while the sheet can be pulled away. */}
        {!centered && <span className="nw-modal-grabber" data-stuck={!closeOnEscape || undefined} aria-hidden="true" />}
        <div className="nw-modal-head">
          <div className="nw-modal-heading">
            <h2 id={titleId} className="nw-modal-title">
              {title}
            </h2>
            {description ? (
              <p id={descriptionId} className="nw-modal-desc">
                {description}
              </p>
            ) : null}
          </div>
          {showClose ? (
            <button type="button" className="nw-modal-close" onClick={close} aria-label={closeLabel}>
              <Icon name="close" size={18} />
            </button>
          ) : null}
        </div>
        {children ? <div className={`nw-modal-body${bodyClassName ? ` ${bodyClassName}` : ''}`}>{children}</div> : null}
        {footer ? <div className="nw-modal-foot">{footer}</div> : null}
      </div>
    </div>,
    target
  );
}

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from './ui';

// After 21st.dev "Dropdown Menu" by @shadcn, rebuilt without Radix: a button
// that opens a list of actions, with arrow keys, Escape and focus return.
// Actions that hurt a player ask for a second press inside the menu.

export type ActionMenuItem = {
  key: string;
  label: string;
  icon?: IconName;
  danger?: boolean;
  /** Shown after the first press. Without it the action runs at once. */
  confirmLabel?: string;
  onSelect: () => void;
};

const MENU_WIDTH = 232;
const ITEM_HEIGHT = 44;

export function ActionMenu({ label, items }: { label: string; items: ActionMenuItem[] }) {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const open = place !== null;

  const close = useCallback((returnFocus: boolean) => {
    setPlace(null);
    setArmed(null);
    if (returnFocus) buttonRef.current?.focus({ preventScroll: true });
  }, []);

  const show = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.max(8, Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8));
    const below = window.innerHeight - rect.bottom > items.length * ITEM_HEIGHT + 24;
    setPlace(below ? { left, top: rect.bottom + 4 } : { left, bottom: window.innerHeight - rect.top + 4 });
  };

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target)) close(false);
    };
    const leave = () => close(false);
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', leave);
    window.addEventListener('scroll', leave, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', leave);
      window.removeEventListener('scroll', leave, { capture: true });
    };
  }, [open, close]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'Tab') {
      close(true);
      return;
    }
    const entries = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const current = entries.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === 'ArrowDown'
        ? (current + 1) % entries.length
        : event.key === 'ArrowUp'
          ? (current - 1 + entries.length) % entries.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? entries.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    entries[next]?.focus();
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="btn btn-sm btn-ghost btn-icon action-menu-button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? close(false) : show())}
      >
        <Icon name="more" size={18} />
      </button>
      {place &&
        createPortal(
          <div
            ref={menuRef}
            id={id}
            role="menu"
            aria-label={label}
            className="action-menu"
            style={{ ...place, width: MENU_WIDTH }}
            onKeyDown={onKeyDown}
          >
            {items.map((item) => {
              const asking = armed === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className="action-menu-item"
                  data-danger={item.danger || undefined}
                  data-armed={asking || undefined}
                  onClick={() => {
                    if (item.confirmLabel && !asking) {
                      setArmed(item.key);
                      return;
                    }
                    close(true);
                    item.onSelect();
                  }}
                >
                  {item.icon && <Icon name={item.icon} size={16} />}
                  {asking ? item.confirmLabel : item.label}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import type { Language } from '../api';
import { useSecondTap } from '../hooks';
import { pick } from '../i18n';
import { Icon, type IconName } from './ui';

// After 21st.dev "Hold to Confirm" by @ddoemonn (id 23527): the button fills up while it is
// held, and letting go early does nothing. For what cannot be undone.

const HOLD_MS = 900;

export function HoldButton({
  label,
  icon,
  lang,
  onConfirm,
  className = ''
}: {
  /** Says that it has to be held, as nothing else does. */
  label: string;
  icon?: IconName;
  lang: Language;
  onConfirm: () => void;
  className?: string;
}) {
  const [held, setHeld] = useState(false);
  /** Let go too early a moment ago. */
  const [early, setEarly] = useState(false);
  const timer = useRef(0);
  // A screen reader presses without holding, so there it takes a second press.
  const press = useSecondTap(6000);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!early) return;
    const hide = window.setTimeout(() => setEarly(false), 1800);
    return () => window.clearTimeout(hide);
  }, [early]);

  const begin = () => {
    window.clearTimeout(timer.current);
    setHeld(true);
    setEarly(false);
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      setHeld(false);
      navigator.vibrate?.(18);
      onConfirm();
    }, HOLD_MS);
  };
  const letGo = () => {
    if (!timer.current) return;
    window.clearTimeout(timer.current);
    timer.current = 0;
    setHeld(false);
    setEarly(true);
  };
  const isKey = (event: KeyboardEvent) => event.key === 'Enter' || event.key === ' ';
  return (
    <button
      type="button"
      className={`btn hold-button ${className}`}
      style={{ '--hold-ms': `${HOLD_MS}ms` } as CSSProperties}
      data-held={held || undefined}
      onPointerDown={(event) => event.button === 0 && begin()}
      onPointerUp={letGo}
      onPointerLeave={letGo}
      onPointerCancel={letGo}
      // A long press is what phones open a menu for.
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (!isKey(event)) return;
        event.preventDefault();
        if (!event.repeat) begin();
      }}
      onKeyUp={(event) => {
        if (!isKey(event)) return;
        event.preventDefault();
        letGo();
      }}
      onBlur={letGo}
      onClick={(event: MouseEvent) => {
        if (event.detail === 0 && press.press(true)) onConfirm();
      }}
    >
      {icon && <Icon name={icon} size={18} />}
      <span aria-live="polite">
        {press.armed
          ? pick(lang, 'Press again to confirm', 'กดอีกครั้งเพื่อยืนยัน')
          : held || early
            ? pick(lang, 'Keep holding…', 'กดค้างไว้…')
            : label}
      </span>
    </button>
  );
}

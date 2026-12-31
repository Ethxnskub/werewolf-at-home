import { useEffect, useRef } from 'react';

// Hint after 21st.dev "Kbd Button" by @uiable: the key sits inside the button
// it presses. Screen readers get it from aria-keyshortcuts instead.
export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="kbd" aria-hidden="true">
      {children}
    </kbd>
  );
}

const TYPING = 'input, textarea, select, [contenteditable="true"]';
const OVERLAYS = '.nw-modal-overlay, .action-menu, dialog[open]';

/**
 * Runs `action` when a letter key is pressed anywhere on the page. Takes the
 * physical key, so it also works while a Thai keyboard layout is active.
 */
export function useShortcut(letter: string, action: () => void, enabled = true): void {
  const latest = useRef(action);
  latest.current = action;
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== `Key${letter}` || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.target instanceof Element && event.target.closest(TYPING)) return;
      if (document.querySelector(OVERLAYS)) return;
      event.preventDefault();
      latest.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [letter, enabled]);
}

import { useEffect } from 'react';

/** Keeps the screen on while `active`. A locked phone hears nothing of the game, and drops the microphone. */
export function useScreenAwake(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    // The browser lets go whenever the page is out of sight, so this asks again each time.
    const hold = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock.request('screen').then(
        (next) => {
          if (over) void next.release();
          else lock = next;
        },
        // Not when the battery is low, for one.
        () => undefined
      );
    };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', hold);
      void lock?.release();
    };
  }, [active]);
}

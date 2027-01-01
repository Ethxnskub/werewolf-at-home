import { useEffect, useReducer } from 'react';
import type { Language } from '../api';
import { lastSeenText } from './helpers';

/** How long ago someone left, counted in minutes. */
export function LastSeen({ at, lang }: { at: number; lang: Language }) {
  const [, tick] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, []);
  return <>{lastSeenText(Date.now(), at, lang)}</>;
}

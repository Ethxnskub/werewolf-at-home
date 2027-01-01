import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from './api';
import { storage } from './storage';

/** The language of this device. Changing it is remembered for the next visit. */
export function useLanguage(): [Language, (lang: Language) => void] {
  const [lang, setLang] = useState<Language>(() => storage.getLang());
  const choose = useCallback((next: Language) => {
    storage.setLang(next);
    setLang(next);
  }, []);
  return [lang, choose];
}

/**
 * Buttons that ask for a second tap. `press` returns false for the first tap and
 * true for the second, if that one comes in time. `armed` is the button that waits
 * for it, for lists where each row has its own.
 */
export function useSecondTap<K = true>(ms = 3500): { armed: K | null; press: (key: K) => boolean; disarm: () => void } {
  const [armed, setArmed] = useState<K | null>(null);
  useEffect(() => {
    if (armed === null) return;
    const timer = window.setTimeout(() => setArmed(null), ms);
    return () => window.clearTimeout(timer);
  }, [armed, ms]);
  const press = (key: K) => {
    const confirmed = armed === key;
    setArmed(confirmed ? null : key);
    return confirmed;
  };
  const disarm = useCallback(() => setArmed(null), []);
  return { armed, press, disarm };
}

/** Always calls the latest version of a function, without counting as a change. */
export function useLatest<T>(value: T): { readonly current: T } {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  return latest;
}

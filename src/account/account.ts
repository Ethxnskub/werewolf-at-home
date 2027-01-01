import { useEffect, useSyncExternalStore } from 'react';
import { ApiError, fetchAccount, type AccountView } from '../api';
import { storage } from '../storage';

// Who is logged in on this device. Where the server has no accounts nobody has to be,
// and everything works with a nickname alone.

interface AccountState {
  /** False until it is known whether there are accounts here at all. */
  ready: boolean;
  on: boolean;
  account: AccountView | null;
}

let state: AccountState = { ready: false, on: false, account: null };
const listeners = new Set<() => void>();

function set(next: Partial<AccountState>): void {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

let asking: Promise<void> | null = null;

/** Asks the server once, however many screens want to know. */
function ask(): Promise<void> {
  asking ??= fetchAccount()
    .then(({ on, account }) => {
      if (on && !account) storage.setAccountToken(null);
      set({ ready: true, on, account });
    })
    .catch((error: unknown) => {
      // Without an answer the form is there anyway, and joining tells what is missing.
      set({ ready: true });
      if (error instanceof ApiError && !error.refused) asking = null;
    });
  return asking;
}

export function startSession({ token, account }: { token: string; account: AccountView }): void {
  storage.setAccountToken(token);
  set({ ready: true, on: true, account });
}

/** On this device only. Its rooms go too, so that whoever has the phone next cannot sit down in them. */
export function endSession(): void {
  storage.setAccountToken(null);
  storage.forgetSeats();
  set({ account: null });
}

/** The server no longer knows this login. */
export function loginRequired(): void {
  storage.setAccountToken(null);
  set({ ready: true, on: true, account: null });
}

export function useAccount(): AccountState {
  useEffect(() => void ask(), []);
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}

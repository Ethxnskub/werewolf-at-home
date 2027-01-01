import { useSyncExternalStore } from 'react';
import { browserKind } from './voice/microphone';

// Putting the game on the home screen. There is no service worker on purpose: browsers
// no longer ask for one, and without it a phone can never be stuck on an old version.

/** How this device does it: the browser's own question, or by hand in a menu. */
export type InstallWay = 'prompt' | 'iphone' | 'samsung' | 'android';

/** Sent by Chromium browsers once the page can be installed. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface Device {
  agent: string;
  /** Fingers it can feel. A new iPad calls itself a Mac, which has none. */
  touchPoints: number;
  /** Opened from the home screen already. */
  standalone: boolean;
  canAsk: boolean;
}

export function wayToInstall({ agent, touchPoints, standalone, canAsk }: Device): InstallWay | null {
  // The browser inside LINE and the like has no home screen to offer.
  if (standalone || browserKind(agent) === 'inside-app') return null;
  if (/iPhone|iPad|iPod/.test(agent) || (agent.includes('Macintosh') && touchPoints > 1)) return 'iphone';
  if (!agent.includes('Android')) return null;
  if (canAsk) return 'prompt';
  return browserKind(agent) === 'samsung' ? 'samsung' : 'android';
}

let question: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/** Call it before the page is drawn: the browser says only once that it can ask. */
export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    // On a computer the browser shows its own button, which is enough.
    if (!navigator.userAgent.includes('Android')) return;
    event.preventDefault();
    question = event as InstallPromptEvent;
    changed();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    changed();
  });
}

/** Straight from a tap. True when the game is on the home screen now. */
export async function askToInstall(): Promise<boolean> {
  const asking = question;
  if (!asking) return false;
  // Each question can be asked only once.
  question = null;
  await asking.prompt();
  const { outcome } = await asking.userChoice;
  changed();
  return outcome === 'accepted';
}

function currentWay(): InstallWay | null {
  if (installed) return null;
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return wayToInstall({ agent: navigator.userAgent, touchPoints: navigator.maxTouchPoints, standalone, canAsk: question !== null });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstallWay(): InstallWay | null {
  return useSyncExternalStore(subscribe, currentWay, () => null);
}

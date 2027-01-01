/** Why the microphone does not work: refused, used by another app, not there, or kept back by the app this page is open in. */
export type MicProblem = 'blocked' | 'busy' | 'missing' | 'inside-app';

export type BrowserKind = 'samsung' | 'chrome' | 'inside-app' | 'other';

const LINE = /\bLine\//;
/** Chat and social apps open links in a browser of their own, which rarely passes the microphone on. */
const INSIDE_APP = /\bLine\/|FBAN|FBAV|FB_IAB|Instagram|TikTok|musical_ly|Bytedance|MicroMessenger|; wv\)/;

export function browserKind(agent = navigator.userAgent): BrowserKind {
  if (INSIDE_APP.test(agent)) return 'inside-app';
  if (agent.includes('SamsungBrowser/')) return 'samsung';
  return agent.includes('Android') && agent.includes('Chrome/') ? 'chrome' : 'other';
}

/** LINE opens an address with this in the phone's own browser instead of its built-in one. */
export function outsideLine(url: string): string {
  const address = new URL(url);
  address.searchParams.set('openExternalBrowser', '1');
  return address.href;
}

/** The way out of LINE for this page, or null when it is not open in there. */
export function exitFromLine(): string | null {
  return LINE.test(navigator.userAgent) ? outsideLine(window.location.href) : null;
}

export function micProblemOf(error: unknown, browser = browserKind()): MicProblem {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotFoundError') return 'missing';
  if (name === 'NotReadableError' || name === 'AbortError') return 'busy';
  return browser === 'inside-app' ? 'inside-app' : 'blocked';
}

export const MIC_WISHES = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

/**
 * Asks for the microphone. Call it straight from a tap: browsers trust a question
 * that someone asked for, and stop asking after it was waved away a few times.
 */
export async function openMicrophone(): Promise<MediaStreamTrack> {
  // Missing in some built-in browsers, and on pages without https.
  if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('No microphone for this page.', 'NotAllowedError');
  const open = (audio: MediaTrackConstraints | true) => navigator.mediaDevices.getUserMedia({ audio });
  const stream = await open(MIC_WISHES).catch((error: unknown) => {
    // Some phones cannot start the microphone together with these wishes.
    const name = error instanceof Error ? error.name : '';
    if (['OverconstrainedError', 'NotReadableError', 'AbortError'].includes(name)) return open(true);
    throw error;
  });
  return stream.getAudioTracks()[0]!;
}

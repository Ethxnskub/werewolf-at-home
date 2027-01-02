import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserKind, exitFromLine, micProblemOf, openMicrophone, outsideLine, voiceTrack } from '../src/voice/microphone';
import { MicTrouble } from '../src/voice/MicTrouble';

const SAMSUNG = 'Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36';
const CHROME = 'Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36';
const LINE = 'Mozilla/5.0 (Linux; Android 15; SM-S921B Build/AP3A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/142.0.0.0 Mobile Safari/537.36 Line/15.2.0/IAB';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const PAGE = 'https://village.test/join/482913?lang=th';

const failure = (name: string) => Object.assign(new Error(name), { name });

function onDevice(userAgent: string, getUserMedia?: (wishes: { audio: unknown }) => Promise<unknown>): void {
  vi.stubGlobal('navigator', { userAgent, mediaDevices: getUserMedia && { getUserMedia } });
  vi.stubGlobal('window', { location: { href: PAGE } });
}

afterEach(() => vi.unstubAllGlobals());

describe('the microphone', () => {
  it('tells browsers apart, and those inside other apps', () => {
    expect([SAMSUNG, CHROME, LINE, IPHONE].map((agent) => browserKind(agent))).toEqual(['samsung', 'chrome', 'inside-app', 'other']);
    expect(browserKind(`${IPHONE} Instagram 300.0`)).toBe('inside-app');
  });

  it('tells refused from busy, missing and kept back', () => {
    const problem = (name: string, browser: 'samsung' | 'inside-app' = 'samsung') => micProblemOf(failure(name), browser);
    expect(problem('NotAllowedError')).toBe('blocked');
    expect(problem('NotAllowedError', 'inside-app')).toBe('inside-app');
    expect(problem('NotReadableError', 'inside-app')).toBe('busy');
    expect(problem('NotFoundError')).toBe('missing');
  });

  it('settles for less when a phone cannot do everything at once', async () => {
    const track = { kind: 'audio' };
    const getUserMedia = vi.fn(({ audio }: { audio: unknown }) =>
      audio === true ? Promise.resolve({ getAudioTracks: () => [track] }) : Promise.reject(failure('NotReadableError'))
    );
    onDevice(SAMSUNG, getUserMedia);
    expect(await openMicrophone()).toBe(track);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
  });

  it('does not ask twice when someone said no, and knows pages that cannot ask', async () => {
    const getUserMedia = vi.fn(() => Promise.reject(failure('NotAllowedError')));
    onDevice(CHROME, getUserMedia);
    await expect(openMicrophone()).rejects.toMatchObject({ name: 'NotAllowedError' });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    onDevice(LINE);
    expect(micProblemOf(await openMicrophone().catch((error: unknown) => error))).toBe('inside-app');
  });

  it('is named as one, as the voice room takes nothing else', async () => {
    const { Track } = await import('livekit-client');
    const { TrackSource } = await import('livekit-server-sdk');
    const open = Object.assign(new EventTarget(), { kind: 'audio', readyState: 'live', enabled: true, getSettings: () => ({}), getConstraints: () => ({}), stop: () => undefined });
    vi.stubGlobal('MediaStream', class { getTracks = () => [open]; });
    const { source } = await voiceTrack(open as unknown as MediaStreamTrack);
    expect(source).toBe(Track.Source.Microphone);
    // What `setTalking` in server/voice.ts allows, in the words of this side.
    expect(Track.sourceFromProto(TrackSource.MICROPHONE)).toBe(source);
  });

  it('leads out of LINE, and keeps the rest of the address', () => {
    expect(outsideLine(PAGE)).toBe(`${PAGE}&openExternalBrowser=1`);
    onDevice(LINE);
    expect(exitFromLine()).toBe(`${PAGE}&openExternalBrowser=1`);
    onDevice(CHROME);
    expect(exitFromLine()).toBeNull();
  });

  it('offers what helps with each problem', () => {
    const show = (agent: string, problem: 'blocked' | 'busy' | 'inside-app', lang: 'en' | 'th' = 'en') => {
      onDevice(agent);
      return renderToStaticMarkup(createElement(MicTrouble, { problem, lang, openMic: () => Promise.resolve(false) }));
    };
    expect(show(SAMSUNG, 'blocked')).toContain('Allow the microphone');
    expect(show(SAMSUNG, 'busy')).toMatch(/perhaps a call.*Try again/);
    expect(show(LINE, 'inside-app')).toContain('openExternalBrowser=1');
    expect(show(`${CHROME} Instagram 300.0`, 'inside-app')).not.toContain('Open in the browser');
    expect(show(SAMSUNG, 'blocked', 'th')).toContain('อนุญาตไมโครโฟน');
  });
});

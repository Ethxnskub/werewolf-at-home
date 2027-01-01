import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { wayToInstall } from '../src/install';

const AGENTS = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  chrome: 'Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36',
  line: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/15.2.0',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
};
const way = (agent: keyof typeof AGENTS, more = {}) =>
  wayToInstall({ agent: AGENTS[agent], touchPoints: 5, standalone: false, canAsk: false, ...more });

describe('adding the game to the home screen', () => {
  it('is offered in the way each phone knows', () => {
    expect(way('chrome', { canAsk: true })).toBe('prompt');
    expect(way('chrome')).toBe('android');
    expect(way('samsung')).toBe('samsung');
    expect(way('iphone')).toBe('iphone');
    expect(way('mac')).toBe('iphone');
  });

  it('is not offered on a computer, inside another app, or when it is done', () => {
    expect(way('windows', { touchPoints: 0, canAsk: true })).toBeNull();
    expect(way('mac', { touchPoints: 0 })).toBeNull();
    expect(way('line')).toBeNull();
    for (const agent of ['iphone', 'chrome', 'samsung'] as const) expect(way(agent, { standalone: true, canAsk: true })).toBeNull();
  });

  it('has icons of the sizes that the manifest names, and a page that links to them', () => {
    const manifest = JSON.parse(fs.readFileSync('public/app.webmanifest', 'utf8')) as { icons: Array<{ src: string; sizes: string; purpose: string }> };
    for (const { src, sizes } of manifest.icons) {
      const png = fs.readFileSync(`public${src}`);
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
    }
    expect(manifest.icons.map(({ purpose }) => purpose)).toContain('maskable');
    const page = fs.readFileSync('index.html', 'utf8');
    for (const [, href] of page.matchAll(/<link [^>]*href="(\/[^"]+)"/g)) expect(fs.existsSync(`public${href}`), href).toBe(true);
    expect(page).toContain('rel="manifest"');
  });
});

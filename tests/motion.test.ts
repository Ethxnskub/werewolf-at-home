import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.join(__dirname, '..');
const sheets = ['src/styles.css', 'src/town.css', 'src/overhaul.css', 'src/nightwatch.css', 'src/motion.css', 'src/css/glass.css', 'src/css/table.css', 'src/css/components.css', 'index.html'];
const css = sheets.map((file) => fs.readFileSync(path.join(root, file), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');

/** Changing any of these moves other content, so the browser lays the page out again on every frame. */
const LAYOUT = /^(width|height|(min|max)-(width|height)|top|right|bottom|left|inset|margin.*|padding.*|letter-spacing|font-size|line-height|gap)$/;
/** The only properties cheap enough to change on every frame for as long as a screen is open. */
const ENDLESS = new Set(['opacity', 'transform', 'translate', 'scale', 'rotate', 'animation-timing-function']);

function keyframes(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const match of css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)) {
    found.set(match[1]!, [...match[2]!.matchAll(/([\w-]+)\s*:/g)].map((property) => property[1]!));
  }
  return found;
}

describe('animations', () => {
  const all = keyframes();

  it('never animate layout', () => {
    expect(all.size).toBeGreaterThan(40);
    const offenders = [...all].flatMap(([name, properties]) => properties.filter((p) => LAYOUT.test(p)).map((p) => `${name}: ${p}`));
    expect(offenders).toEqual([]);
    const transitions = [...css.matchAll(/transition:([^;}]*)/g)].flatMap((match) =>
      match[1]!.split(/,(?![^(]*\))/).map((part) => part.trim().split(/\s+/)[0]!)
    );
    expect(transitions.filter((property) => property === 'all' || LAYOUT.test(property))).toEqual([]);
  });

  it('switch transitions off, not just down, for people who ask for less motion', () => {
    const everything = [...css.matchAll(/\*,\s*\*::before,\s*\*::after\s*\{([^}]*animation-duration[^}]*)\}/g)].map((match) => match[1]!);
    expect(everything.length).toBeGreaterThan(0);
    for (const rule of everything) {
      expect(rule).toContain('transition: none !important');
      expect(rule).not.toContain('transition-duration');
    }
  });

  it('only run forever on cheap properties', () => {
    const endless = [...css.matchAll(/animation:([^;}]*)/g)]
      .flatMap((match) => match[1]!.split(/,(?![^(]*\))/))
      .filter((part) => /\binfinite\b/.test(part))
      .map((part) => part.trim().split(/\s+/)[0]!);
    expect(endless.length).toBeGreaterThan(5);
    for (const name of endless) expect([name, all.get(name)?.filter((p) => !ENDLESS.has(p))]).toEqual([name, []]);
  });

  it('refer to keyframes that exist', () => {
    const used = [...css.matchAll(/animation(?:-name)?:([^;}]*)/g)]
      .flatMap((match) => match[1]!.split(/,(?![^(]*\))/))
      .map((part) => part.trim().split(/\s+/)[0]!)
      .filter((name) => name && name !== 'none');
    expect([...new Set(used)].filter((name) => !all.has(name))).toEqual([]);
  });
});

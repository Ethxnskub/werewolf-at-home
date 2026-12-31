import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isNewNomination } from '../src/sound';

describe('nomination sound', () => {
  it('announces each nomination once', () => {
    expect(isNewNomination(null, 'a')).toBe(true);
    expect(isNewNomination('a', 'a')).toBe(false);
    expect(isNewNomination('a', 'b')).toBe(true);
    expect(isNewNomination('a', null)).toBe(false);
  });

  it('stays quiet when a page opens during a nomination', () => {
    expect(isNewNomination(undefined, 'a')).toBe(false);
  });

  it('ships the sound file', () => {
    expect(fs.statSync(path.join(__dirname, '../public/sounds/nomination.mp3')).size).toBeGreaterThan(5000);
  });
});

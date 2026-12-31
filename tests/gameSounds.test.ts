import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { momentOf, soundCues, type Moment } from '../src/sound';

const at = (phase: Moment['phase'], patch: Partial<Moment> = {}): Moment => ({
  phase,
  nominationId: null,
  dead: [],
  winner: null,
  ...patch
});

describe('game sounds', () => {
  it('announces each nomination once', () => {
    expect(soundCues(at('DAY'), at('DAY', { nominationId: 'a' })).now).toEqual(['nomination']);
    expect(soundCues(at('DAY', { nominationId: 'a' }), at('DAY', { nominationId: 'a' })).now).toEqual([]);
    expect(soundCues(at('DAY', { nominationId: 'a' }), at('DAY', { nominationId: 'b' })).now).toEqual(['nomination']);
  });

  it('opens each scene with its own sound', () => {
    expect(soundCues(at('DEALING'), at('NIGHT'))).toEqual({ now: [], scene: 'night' });
    expect(soundCues(at('NIGHT'), at('DAWN_REVIEW'))).toEqual({ now: [], scene: 'dawn' });
    expect(soundCues(at('DAY', { nominationId: 'a' }), at('VOTING', { nominationId: 'a' }))).toEqual({ now: ['vote'], scene: null });
    expect(soundCues(at('NIGHT'), at('NIGHT'))).toEqual({ now: [], scene: null });
  });

  it('marks a death before the next scene, and celebrates by winner', () => {
    expect(soundCues(at('VOTING'), at('NIGHT', { dead: ['x'] }))).toEqual({ now: ['death'], scene: 'night' });
    expect(soundCues(at('VOTING'), at('ENDED', { dead: ['x'], winner: 'village' })).scene).toBe('win');
    expect(soundCues(at('NIGHT'), at('ENDED', { winner: 'wolf' })).scene).toBe('wolves');
    // A new game brings everyone back, which is not a death.
    expect(soundCues(at('ENDED', { dead: ['x'] }), at('DEALING'))).toEqual({ now: [], scene: null });
  });

  it('reads any kind of view', () => {
    expect(momentOf(null)).toBeUndefined();
    expect(momentOf({ phase: 'ENDED', players: [{ id: 'a', alive: false }], game: { winner: 'wolf' } })).toEqual(
      at('ENDED', { dead: ['a'], winner: 'wolf' })
    );
  });

  it('ships every sound file', () => {
    for (const name of ['nomination', 'night', 'dawn', 'death', 'vote', 'win', 'wolves']) {
      expect(fs.statSync(path.join(__dirname, `../public/sounds/${name}.mp3`)).size).toBeGreaterThan(5000);
    }
  });
});

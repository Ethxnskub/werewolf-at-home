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
    expect(soundCues(at('DAY'), at('DAY', { nominationId: 'a' })).now).toBe('nomination');
    expect(soundCues(at('DAY', { nominationId: 'a' }), at('DAY', { nominationId: 'a' })).now).toBeNull();
    expect(soundCues(at('DAY', { nominationId: 'a' }), at('DAY', { nominationId: 'b' })).now).toBe('nomination');
  });

  it('opens each scene with its own sound', () => {
    expect(soundCues(at('DEALING'), at('NIGHT'))).toEqual({ now: null, scene: 'nightfall' });
    expect(soundCues(at('NIGHT'), at('DAWN_REVIEW'))).toEqual({ now: null, scene: 'dawn' });
    expect(soundCues(at('DAY', { nominationId: 'a' }), at('VOTING', { nominationId: 'a' }))).toEqual({ now: 'vote', scene: null });
    expect(soundCues(at('NIGHT'), at('NIGHT'))).toEqual({ now: null, scene: null });
  });

  it('breaks the day with its own sound, or with that of a death', () => {
    expect(soundCues(at('DAWN_REVIEW'), at('DAY'))).toEqual({ now: null, scene: 'day' });
    expect(soundCues(at('NIGHT'), at('DAY'))).toEqual({ now: null, scene: 'day' });
    expect(soundCues(at('DAWN_REVIEW'), at('DAY', { dead: ['x'] }))).toEqual({ now: 'death', scene: null });
    // A vote that failed goes back to the same day.
    expect(soundCues(at('VOTING'), at('DAY'))).toEqual({ now: null, scene: null });
  });

  it('marks a death before the next scene, and celebrates by winner', () => {
    expect(soundCues(at('VOTING'), at('NIGHT', { dead: ['x'] }))).toEqual({ now: 'death', scene: 'nightfall' });
    expect(soundCues(at('VOTING'), at('ENDED', { dead: ['x'], winner: 'village' })).scene).toBe('win');
    expect(soundCues(at('NIGHT'), at('ENDED', { winner: 'wolf' })).scene).toBe('wolves');
    // A new game brings everyone back, which is not a death.
    expect(soundCues(at('ENDED', { dead: ['x'] }), at('DEALING'))).toEqual({ now: null, scene: null });
  });

  it('plays one sound for what happened at the same moment', () => {
    expect(soundCues(at('DAY'), at('VOTING', { nominationId: 'a' })).now).toBe('vote');
    expect(soundCues(at('DAY', { nominationId: 'a' }), at('VOTING', { nominationId: 'a', dead: ['x'] })).now).toBe('death');
  });

  it('reads any kind of view', () => {
    expect(momentOf(null)).toBeUndefined();
    expect(momentOf({ phase: 'ENDED', players: [{ id: 'a', alive: false }], game: { winner: 'wolf' } })).toEqual(
      at('ENDED', { dead: ['a'], winner: 'wolf' })
    );
  });

  it('ships every sound file', () => {
    for (const name of ['nomination', 'nightfall', 'dawn', 'day', 'death', 'vote', 'win', 'wolves']) {
      expect(fs.statSync(path.join(__dirname, `../public/sounds/${name}.mp3`)).size).toBeGreaterThan(5000);
    }
  });
});

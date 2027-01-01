import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE_DEFINITIONS } from '../shared/roles';
import type { GameState } from '../server/game/types';
import { buildGameOver } from '../server/views/common';
import { tellStory } from '../src/story';
import { playGame } from './simulate';

// Each game is played by dice with a fixed seed, so a failure can be played again.
// For a longer hunt: GAMES=50 npx vitest run tests/playthrough.test.ts
const GAMES = Number(process.env.GAMES ?? 4);

/** What is wrong with the story of a game: a death that is missing or told twice, or words that are. */
function untold(state: GameState): string[] {
  const { log, allRoles } = buildGameOver(state)!;
  const deaths = new Map<string, number>();
  for (const { type, detail } of log!) if (type === 'player.died') deaths.set(String(detail!.playerId), (deaths.get(String(detail!.playerId)) ?? 0) + 1);
  return (['en', 'th'] as const).flatMap((lang) => {
    const chapters = tellStory(log!, allRoles, lang);
    if (chapters.length === 0) return [];
    const beats = chapters.flatMap((chapter) => chapter.beats);
    const flaws = beats.filter(({ title, outcome }) => !title || (outcome && !outcome.text)).map((beat) => `${lang}: no words for ${JSON.stringify(beat)}`);
    if (new Set(beats.map(({ id }) => id)).size !== beats.length) flaws.push(`${lang}: two beats with one id`);
    if (chapters.some((chapter, at) => chapter.beats.length === 0 && at < chapters.length - 1)) flaws.push(`${lang}: an empty chapter`);
    if (beats.filter(({ ending }) => ending).length !== 1 || !beats.at(-1)!.ending) flaws.push(`${lang}: does not end with who won`);
    for (const { id, name } of state.players) {
      const dies = lang === 'en' ? [`${name} dies`, `${name} died in their place`] : [`${name} เสียชีวิต`, `${name} ยอมตายแทน`];
      const turned = /joined the|turned into|เข้าร่วมฝ่าย|กลายเป็น/;
      const times = chapters.reduce((sum, { beats: told }) => {
        const own = told.filter(({ title, outcome }) => dies.includes(title) || dies.includes(outcome?.text ?? '')).length;
        // Several can strike the same victim in one night, which is one death.
        const struck = told.some(
          ({ title, targets, outcome }) => !dies.includes(title) && targets.some((target) => target.id === id) && outcome?.tone === 'danger' && !turned.test(outcome.text),
        );
        return sum + own + Number(struck);
      }, 0);
      if (times !== (deaths.get(id) ?? 0)) flaws.push(`${lang}: ${name} died ${deaths.get(id) ?? 0} times, told ${times}`);
    }
    return flaws;
  });
}

describe('whole games, played at random', () => {
  beforeEach(() => void vi.spyOn(Math, 'random').mockReturnValue(0.4));
  afterEach(() => vi.restoreAllMocks());

  it.each(ROLE_DEFINITIONS.map((role, index) => [role.key, index] as const))(
    'never get stuck, leak a role or name a wrong winner with a %s',
    (key, index) => {
      for (let game = 0; game < GAMES; game += 1) {
        const { flaws, state } = playGame(index * 1000 + game, key);
        expect(flaws).toEqual([]);
        if (state.phase === 'ENDED') expect(untold(state)).toEqual([]);
      }
    },
    60_000,
  );
});

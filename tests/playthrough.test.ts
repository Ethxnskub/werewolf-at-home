import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROLE_DEFINITIONS } from '../shared/roles';
import { playGame } from './simulate';

// Each game is played by dice with a fixed seed, so a failure can be played again.
// For a longer hunt: GAMES=50 npx vitest run tests/playthrough.test.ts
const GAMES = Number(process.env.GAMES ?? 4);

describe('whole games, played at random', () => {
  beforeEach(() => void vi.spyOn(Math, 'random').mockReturnValue(0.4));
  afterEach(() => vi.restoreAllMocks());

  it.each(ROLE_DEFINITIONS.map((role, index) => [role.key, index] as const))(
    'never get stuck, leak a role or name a wrong winner with a %s',
    (key, index) => {
      for (let game = 0; game < GAMES; game += 1) {
        const { flaws } = playGame(index * 1000 + game, key);
        expect(flaws).toEqual([]);
      }
    },
    60_000,
  );
});

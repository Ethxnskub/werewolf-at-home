import { describe, expect, it } from 'vitest';
import { dealRoles, wolfChances, WOLF_PITY } from '../server/game/deal';
import { countWolfWaits, resultStatement } from '../server/store/results';
import { customGame } from './testUtils';

const DECK = ['werewolf', 'alpha_wolf', 'seer', 'minion', 'villager', 'villager', 'villager', 'villager'];

/** How often each seat got a werewolf card. */
function measure(deck: string[], waits: number[], deals: number): number[] {
  const wolves = waits.map(() => 0);
  for (let n = 0; n < deals; n += 1) {
    dealRoles(deck, waits).forEach((role, seat) => {
      if (role === 'werewolf' || role === 'alpha_wolf') wolves[seat] += 1;
    });
  }
  return wolves.map((count) => count / deals);
}

describe('the chance of a werewolf card', () => {
  it('is the same for everyone who has waited equally long', () => {
    expect(wolfChances(2, [0, 0, 0, 0])).toEqual([0.5, 0.5, 0.5, 0.5]);
    expect(wolfChances(1, [7, 7, 7, 7, 7])).toEqual(Array(5).fill(0.2));
  });

  it('grows by 2.5% for every game waited, and the chances still add up', () => {
    expect(WOLF_PITY).toBe(0.025);
    const chances = wolfChances(1, [0, 4, 0, 0, 0, 0]);
    expect(chances[1]! - chances[0]!).toBeCloseTo(4 * 0.025, 10);
    expect(chances.reduce((sum, chance) => sum + chance, 0)).toBeCloseTo(1, 10);
  });

  it('keeps growing for a long wait', () => {
    const chances = wolfChances(1, [0, 20, 0, 0, 0, 0]);
    expect(chances[1]! - chances[0]!).toBeCloseTo(20 * 0.025, 10);
  });

  it('never makes anyone certain, however long they wait', () => {
    for (const wolves of [1, 3, 5]) {
      for (const chance of wolfChances(wolves, [5000, 0, 0, 12, 0, 900])) {
        expect(chance).toBeGreaterThan(0);
        expect(chance).toBeLessThan(1);
      }
    }
    expect(wolfChances(0, [3, 0, 1])).toEqual([0, 0, 0]);
    expect(wolfChances(3, [3, 0, 1])).toEqual([1, 1, 1]);
  });
});

describe('dealing', () => {
  it('always deals the whole deck', () => {
    for (let n = 0; n < 2000; n += 1) {
      const waits = DECK.map((_, seat) => (seat * n) % 97);
      expect([...dealRoles(DECK, waits)].sort()).toEqual([...DECK].sort());
    }
    expect(dealRoles(['villager', 'seer'], [1, 0]).sort()).toEqual(['seer', 'villager']);
    expect(dealRoles(['werewolf', 'werewolf'], [1, 0])).toEqual(['werewolf', 'werewolf']);
  });

  it('gives every seat the chance that was worked out for it', () => {
    const waits = [40, 0, 10, 0, 20, 0, 0, 5];
    const expected = wolfChances(2, waits);
    measure(DECK, waits, 60_000).forEach((share, seat) => expect(Math.abs(share - expected[seat]!)).toBeLessThan(0.012));
  });

  it('deals every other card evenly among the rest', () => {
    const seers = [0, 0, 0, 0, 0];
    for (let n = 0; n < 50_000; n += 1) seers[dealRoles(['werewolf', 'seer', 'villager', 'villager', 'villager'], [0, 0, 0, 0, 0]).indexOf('seer')] += 1;
    for (const count of seers) expect(Math.abs(count / 50_000 - 0.2)).toBeLessThan(0.012);
  });
});

describe('games since the last werewolf card', () => {
  type Games = Parameters<typeof countWolfWaits>[0];
  const game = (endedAt: number, players: Array<[string, string, { accountId?: string; dealt?: string }?]>): Games[number] => ({
    id: String(endedAt), endedAt, winner: 'village', rounds: 1, awards: [],
    players: players.map(([name, roleKey, more]) => ({ name, roleKey, won: false, survived: true, ...more })),
  });
  const waitOf = (games: Games, player: { name: string; accountId?: string }) => countWolfWaits(games, [{ id: 'x', ...player }]).get('x');

  it('count up, and start again with any werewolf card', () => {
    const games = [
      game(3, [['mind', 'seer'], ['Nut', 'lone_wolf']]),
      game(1, [['Mind', 'villager'], ['Nut', 'villager']]),
      game(2, [['Mind', 'minion'], ['Nut', 'villager']]),
    ];
    expect(waitOf(games, { name: 'Mind' })).toBe(3);
    expect(waitOf(games, { name: 'Nut' })).toBe(0);
    expect(waitOf(games, { name: 'Newcomer' })).toBe(0);
  });

  it('go by the card that was dealt, not by what it turned into', () => {
    expect(waitOf([game(1, [['Ann', 'werewolf', { dealt: 'cursed' }]])], { name: 'Ann' })).toBe(1);
    expect(waitOf([game(1, [['Ann', 'villager', { dealt: 'werewolf' }]])], { name: 'Ann' })).toBe(0);
    const state = customGame(['cursed', 'werewolf', 'villager', 'villager', 'villager']);
    state.players[0]!.role = 'werewolf';
    state.phase = 'ENDED';
    const { players } = JSON.parse(String(resultStatement(state).args[2])) as Games[number];
    expect(players[0]).toMatchObject({ roleKey: 'werewolf', dealt: 'cursed' });
    expect(players[1]).not.toHaveProperty('dealt');
  });

  it('follow an account under any name, and keep guests apart from it', () => {
    const games = [game(1, [['Ann', 'seer', { accountId: 'a' }]]), game(2, [['Annie', 'seer', { accountId: 'a' }], ['Ann', 'werewolf']])];
    expect(waitOf(games, { name: 'Whoever', accountId: 'a' })).toBe(2);
    expect(waitOf(games, { name: 'Ann' })).toBe(0);
  });
});

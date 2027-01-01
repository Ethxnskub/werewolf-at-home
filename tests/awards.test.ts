import { describe, expect, it } from 'vitest';
import { castVote, nominate, overrideEndGame, overrideRevive, secondNomination } from '../server/game/engine';
import { gameAwards } from '../server/game/awards';
import { addLog } from '../server/game/helpers';
import type { GameState } from '../server/game/types';
import { lineupBalance, lineupsForCount } from '../src/host/lineups';
import { customGame, resolveAndConfirm } from './testUtils';

function vote(state: GameState, by: string, second: string, nominee: string, die: string[]) {
  expect(nominate(state, by, nominee).ok).toBe(true);
  expect(secondNomination(state, second).ok).toBe(true);
  for (const player of state.players.filter((entry) => entry.alive)) {
    castVote(state, player.id, die.includes(player.id) ? 'die' : 'live');
  }
}

function day(roles: string[]): GameState {
  const state = customGame(roles, { start: 'night2' });
  resolveAndConfirm(state);
  expect(state.phase).toBe('DAY');
  return state;
}

const award = (state: GameState, key: string) => gameAwards(state).find((entry) => entry.key === key);

describe('awards', () => {
  it('are only given once the game is over', () => {
    const state = day(['werewolf', 'werewolf', 'villager', 'villager', 'villager', 'villager']);
    expect(gameAwards(state)).toEqual([]);
  });

  it('credit good votes, wrong votes, nominations and a clean disguise', () => {
    const state = day(['werewolf', 'werewolf', 'villager', 'villager', 'villager', 'villager', 'villager']);
    vote(state, 'p3', 'p4', 'p5', ['p6']);
    // Ten seconds later they may nominate again.
    state.day!.nominateAfter = {};
    vote(state, 'p3', 'p4', 'p5', ['p6']);
    vote(state, 'p4', 'p3', 'p1', ['p3', 'p4']);
    overrideEndGame(state, 'wolf');
    expect(award(state, 'detective')).toMatchObject({ playerIds: ['p3', 'p4'], count: 1 });
    expect(award(state, 'misled')).toMatchObject({ playerIds: ['p6'], count: 2 });
    expect(award(state, 'accuser')).toMatchObject({ playerIds: ['p3'], count: 2 });
    expect(award(state, 'suspect')).toMatchObject({ playerIds: ['p5'], count: 2 });
    expect(award(state, 'disguise')?.playerIds).toEqual(['p2']);
  });

  it('judge a vote by the role at that moment', () => {
    const state = day(['werewolf', 'cursed', 'villager', 'villager', 'villager', 'villager', 'villager']);
    vote(state, 'p3', 'p4', 'p2', ['p5']);
    state.players[1]!.role = 'werewolf';
    addLog(state, 'role.change', { playerId: 'p2', from: 'cursed', to: 'werewolf', reason: 'cursed' });
    vote(state, 'p4', 'p3', 'p2', ['p6']);
    overrideEndGame(state, 'wolf');
    expect(award(state, 'detective')?.playerIds).toEqual(['p6']);
  });

  it('credit the healer whose save left no target in the log', () => {
    const state = day(['werewolf', 'witch', 'villager', 'villager', 'villager']);
    addLog(state, 'night.begin', { round: 3 });
    addLog(state, 'night.action', { actorId: 'p2', kind: 'witch', choice: 'heal', targetIds: [], healTargetId: null });
    addLog(state, 'attack.blocked', { targetId: 'p3', source: 'werewolf', blockedBy: 'witch' });
    overrideEndGame(state, 'village');
    expect(award(state, 'guardian')).toMatchObject({ playerIds: ['p2'], count: 1 });
  });

  it('skip ties between many and people who are no longer here', () => {
    const state = day(['werewolf', 'villager', 'villager', 'villager', 'villager', 'villager', 'villager']);
    vote(state, 'p2', 'p3', 'p1', ['p2', 'p3', 'p4', 'p5', 'p6']);
    expect(state.phase).toBe('ENDED');
    expect(award(state, 'detective')).toBeUndefined();
    expect(award(state, 'first_out')?.playerIds).toEqual(['p1']);
    overrideRevive(state, 'p1');
    state.players = state.players.filter((player) => player.id !== 'p1');
    expect(award(state, 'first_out')).toBeUndefined();
  });
});

describe('role setup balance', () => {
  it('adds up role strengths and stays out of the way without roles', () => {
    expect(lineupBalance({})).toBeNull();
    expect(lineupBalance({ werewolf: 0 })).toBeNull();
    expect(lineupBalance({ villager: 5 })).toBe(5);
    expect(lineupBalance({ werewolf: 1, seer: 1, villager: 3 })).toBe(4);
  });

  it('finds no quick lineup hopelessly one-sided', () => {
    for (let players = 5; players <= 20; players += 1) {
      for (const preset of lineupsForCount(players)) {
        expect(Math.abs(lineupBalance(preset.counts)!), preset.label).toBeLessThanOrEqual(12);
      }
    }
  });
});

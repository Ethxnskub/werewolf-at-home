import { describe, expect, it } from 'vitest';
import { advanceNightStep, castVote, confirmNight, leaveGame, nominate, secondNomination } from '../server/game/engine';
import { currentStep } from '../server/game/helpers';
import type { GameState } from '../server/game/types';
import { leaversOf } from '../src/room/useLeavers';
import { customGame, finishToDawn, resolveAndConfirm, rolePlayer, startRound } from './testUtils';

// Someone presses Leave while the game is on. The others must be able to play on.

const V = 'villager';
const idOf = (state: GameState, role: string, index = 0) => rolePlayer(state, role, index).id;

describe('leaving a running game', () => {
  it('takes whoever is alive out of it, and ends it when that decides it', () => {
    const state = customGame(['werewolf', 'seer', V, V, V, V], { start: 'night2' });
    expect(leaveGame(state, idOf(state, 'seer')).ok).toBe(true);
    expect(state.players.map(({ role }) => role)).toEqual(['werewolf', V, V, V, V]);
    expect(state.log.at(-1)?.type).toBe('player.left');
    leaveGame(state, idOf(state, 'werewolf'));
    expect(state).toMatchObject({ phase: 'ENDED', winner: 'village' });
  });

  it('does not wait for the vote of someone who has gone', () => {
    const state = customGame(['werewolf', V, V, V, V, V, V], { start: 'night2' });
    resolveAndConfirm(state);
    const [first, second, third] = [0, 1, 2].map((index) => idOf(state, V, index));
    nominate(state, first!, third!);
    secondNomination(state, second!);
    for (const { id } of state.players) if (id !== second) castVote(state, id, 'live');
    expect(state.phase).toBe('VOTING');
    leaveGame(state, second!);
    expect(state.phase).toBe('DAY');
  });

  it('closes the turn of a Ghost who stops writing, and calls them no more', () => {
    const state = customGame(['ghost', 'werewolf', V, V, V, V, V]);
    const ghost = rolePlayer(state, 'ghost');
    ghost.alive = false;
    startRound(state, 2);
    for (let turn = 0; turn < 10 && currentStep(state.night)?.kind !== 'ghost'; turn += 1) advanceNightStep(state);
    expect(currentStep(state.night)).toMatchObject({ kind: 'ghost', status: 'waiting' });
    leaveGame(state, ghost.id);
    expect(currentStep(state.night)?.status).toBe('done');
    expect(state.players).toContain(ghost);
  });

  it('gives up the shot of a Hunter who would rather go', () => {
    const state = customGame(['hunter', 'werewolf', V, V, V, V, V], { start: 'night2' });
    finishToDawn(state);
    state.night!.resolved!.deaths = [idOf(state, 'hunter')];
    confirmNight(state);
    expect(state.pendingHunterShot).not.toBeNull();
    leaveGame(state, idOf(state, 'hunter'));
    expect(state).toMatchObject({ phase: 'DAY', pendingHunterShot: null });
    // Dead already, so they stay on the list of who was who.
    expect(rolePlayer(state, 'hunter').left).toBe(true);
  });
});

describe('the word that someone left', () => {
  const player = (name: string, username?: string) => ({ id: name, name, username });
  const table = (phase: string, ...names: string[]) => ({ phase, players: names.map((name) => player(name, name === 'Ben' ? 'ben_99' : undefined)) }) as Parameters<typeof leaversOf>[0];
  it('goes round during a game, and not in the lobby or between two games', () => {
    expect(leaversOf(table('DAY', 'Ada', 'Ben'), table('DAY', 'Ada'))).toEqual(['Ben (ben_99)']);
    expect(leaversOf(table('DAY', 'Ada', 'Ben'), table('ENDED', 'Ada'))).toEqual(['Ben (ben_99)']);
    expect(leaversOf(table('DAY', 'Ada'), table('DAY', 'Ada'))).toEqual([]);
    for (const phase of ['LOBBY', 'ENDED']) expect(leaversOf(table(phase, 'Ada', 'Ben'), table('DEALING', 'Ada'))).toEqual([]);
    expect(leaversOf(table('DAY', 'Ada', 'Ben'), table('LOBBY', 'Ada'))).toEqual([]);
    expect(leaversOf(null, table('DAY', 'Ada'))).toEqual([]);
  });
});

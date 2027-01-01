import { describe, expect, it } from 'vitest';
import { advanceNightStep, submitNightAction } from '../server/game/engine';
import type { GameState, NightState } from '../server/game/types';
import { buildModeratorView } from '../server/views/moderator';
import { buildPlayerView } from '../server/views/player';
import type { RoomRecord } from '../server/store';
import { customGame, finishToDawn, rolePlayer, startRound } from './testUtils';

const room = { id: 'room-test', code: '482913', status: 'PLAYING' } as RoomRecord;
const ROLES = ['seer', 'werewolf', 'wolf_cub', 'bodyguard', 'witch', 'villager', 'villager', 'villager'];

/** A second night that opens with the Amulet in the hands of the player with this role. */
function nightWithAmulet(role: string, roles = ROLES): GameState {
  return customGame(roles, { start: 'night2', amuletOn: true, amuletHolderIndex: roles.indexOf(role) });
}

const stepOf = (state: GameState, kind: string) => state.night!.steps.find((step) => step.kind === kind)!;

/** The moderator clicks on until this role is called. */
function callUp(state: GameState, kind: string): void {
  const index = state.night!.steps.indexOf(stepOf(state, kind));
  while (state.night!.currentIndex < index) advanceNightStep(state);
  expect(state.night!.steps[state.night!.currentIndex]!.kind).toBe(kind);
}

describe('whoever holds the Amulet', () => {
  for (const pass of [true, false]) {
    it(`uses their own role too after ${pass ? 'passing it on' : 'keeping it'}`, () => {
      const state = nightWithAmulet('seer');
      const seer = rolePlayer(state, 'seer');
      const [friend] = state.players.filter((player) => player.role === 'villager');
      const wolf = rolePlayer(state, 'werewolf');

      const choice = pass ? { targetId: friend!.id } : { choice: 'skip' };
      expect(submitNightAction(state, seer.id, { kind: 'amulet', ...choice })).toEqual({ ok: true });
      expect(state.amulet!.holderId).toBe(pass ? friend!.id : seer.id);
      // Looking at the Amulet's new holder is not what the Seer asked for.
      expect(state.night!.privateResults?.[seer.id]).toBeUndefined();

      callUp(state, 'seer');
      expect(submitNightAction(state, seer.id, { kind: 'seer', targetId: wolf.id })).toEqual({ ok: true });
      expect(state.night!.privateResults?.[seer.id]).toMatchObject({ targetId: wolf.id, resultEn: 'Werewolf' });
      finishToDawn(state);
      expect(state.night!.resolved!.inspected.map(({ targetId }) => targetId)).toEqual([wolf.id]);
    });
  }

  it('still acts only once in each turn', () => {
    const state = nightWithAmulet('seer');
    const seer = rolePlayer(state, 'seer');
    const again = { ok: false, error: 'You already acted this step.' };
    expect(submitNightAction(state, seer.id, { kind: 'amulet', choice: 'skip' }).ok).toBe(true);
    expect(submitNightAction(state, seer.id, { kind: 'amulet', choice: 'skip' })).toEqual(again);
    callUp(state, 'seer');
    expect(submitNightAction(state, seer.id, { kind: 'seer', targetId: 'p2' }).ok).toBe(true);
    expect(submitNightAction(state, seer.id, { kind: 'seer', targetId: 'p3' })).toEqual(again);
  });

  it('does not turn the pass into their role’s choice', () => {
    const state = nightWithAmulet('spellcaster', [...ROLES, 'spellcaster']);
    const friend = rolePlayer(state, 'villager');
    submitNightAction(state, rolePlayer(state, 'spellcaster').id, { kind: 'amulet', targetId: friend.id });
    finishToDawn(state);
    expect(friend.flags.silencedRound).toBeUndefined();
    expect(state.night!.resolved!.notes).toEqual([]);
  });

  it('is waited for by the rest of the pack', () => {
    const state = nightWithAmulet('werewolf');
    const wolf = rolePlayer(state, 'werewolf');
    const cub = rolePlayer(state, 'wolf_cub');
    const victim = rolePlayer(state, 'villager');
    submitNightAction(state, wolf.id, { kind: 'amulet', choice: 'skip' });
    callUp(state, 'pack');
    submitNightAction(state, cub.id, { kind: 'pack', targetId: victim.id });
    expect(stepOf(state, 'pack').status).toBe('waiting');
    expect(submitNightAction(state, wolf.id, { kind: 'pack', targetId: victim.id })).toEqual({ ok: true });
    expect(stepOf(state, 'pack').status).toBe('done');
    expect(state.night!.packTargets).toEqual([victim.id]);
  });

  it('is asked again on their phone, and counted again by the moderator', () => {
    const state = nightWithAmulet('seer');
    const seer = rolePlayer(state, 'seer');
    submitNightAction(state, seer.id, { kind: 'amulet', targetId: rolePlayer(state, 'villager').id });
    expect(buildPlayerView(room, state, seer.id, [])!.nightPrompt).toMatchObject({ kind: 'amulet', submitted: true });
    callUp(state, 'seer');
    expect(buildPlayerView(room, state, seer.id, [])!.nightPrompt).toMatchObject({ kind: 'seer', submitted: false });
    const steps = buildModeratorView(room, state, [], [], false).night!.steps;
    expect(steps.find(({ kind }) => kind === 'amulet')).toMatchObject({ submittedCount: 1, actions: [{ choice: 'pass' }] });
    expect(steps.find(({ kind }) => kind === 'seer')).toMatchObject({ submittedCount: 0, actions: [] });
  });
});

describe('passing the Amulet on', () => {
  const pass = (state: GameState, from: string, to: string) => submitNightAction(state, from, { kind: 'amulet', targetId: to });

  it('only reaches players who have never held it', () => {
    const state = nightWithAmulet('seer');
    const [first, second] = [rolePlayer(state, 'seer').id, rolePlayer(state, 'villager').id];
    expect(stepOf(state, 'amulet').legalTargets).not.toContain(first);
    expect(pass(state, first, second)).toEqual({ ok: true });

    startRound(state, 3);
    const { actorIds, legalTargets } = stepOf(state, 'amulet');
    expect(actorIds).toEqual([second]);
    expect(legalTargets).toEqual(state.players.map(({ id }) => id).filter((id) => id !== first && id !== second));
    expect(pass(state, second, first)).toEqual({ ok: false, error: 'Choose a legal living player.' });
    expect(state.amulet!.holderId).toBe(second);
  });

  it('wakes nobody once everyone alive has held it, and it still protects', () => {
    const state = nightWithAmulet('villager');
    const holder = state.players.find(({ id }) => id === state.amulet!.holderId)!;
    const [dead] = state.players.filter(({ id, role }) => id !== holder.id && role === 'villager');
    dead!.alive = false;
    state.amulet!.previousHolders = state.players.filter(({ alive }) => alive).map(({ id }) => id);
    startRound(state, 3);
    expect(stepOf(state, 'amulet')).toBeUndefined();
    callUp(state, 'pack');
    for (const wolf of stepOf(state, 'pack').actorIds) submitNightAction(state, wolf, { kind: 'pack', targetId: holder.id });
    finishToDawn(state);
    expect(state.night!.resolved!.saved).toEqual([{ targetId: holder.id, by: 'amulet' }]);
    expect(state.amulet!.destroyed).toBe(true);
  });
});

it('goes on with a night that was saved when choices were kept by player alone', () => {
  const state = nightWithAmulet('seer');
  const seer = rolePlayer(state, 'seer');
  const wolf = rolePlayer(state, 'werewolf');
  const cub = rolePlayer(state, 'wolf_cub');
  const victim = rolePlayer(state, 'villager');
  const night: NightState = state.night!;
  night.actions = {
    [seer.id]: { actorId: seer.id, kind: 'amulet', targetId: null, targetIds: [], choice: 'skip' },
    [wolf.id]: { actorId: wolf.id, kind: 'pack', targetId: victim.id, targetIds: [victim.id] },
  };
  callUp(state, 'pack');
  expect(submitNightAction(state, wolf.id, { kind: 'pack', targetId: cub.id }).ok).toBe(false);
  expect(submitNightAction(state, cub.id, { kind: 'pack', targetId: victim.id }).ok).toBe(true);
  expect(stepOf(state, 'pack').status).toBe('done');
  callUp(state, 'seer');
  expect(submitNightAction(state, seer.id, { kind: 'seer', targetId: wolf.id }).ok).toBe(true);
});

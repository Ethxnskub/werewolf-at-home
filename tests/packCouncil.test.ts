import { describe, expect, it } from 'vitest';
import { advanceNightStep, overrideKill, overrideSetRole, submitNightAction } from '../server/game/engine';
import { currentStep } from '../server/game/helpers';
import type { GameState } from '../server/game/types';
import { buildModeratorView, buildPlayerView } from '../server/views';
import type { RoomRecord } from '../server/store/common';
import { customGame, setStep } from './testUtils';

const V = 'villager';
const room = { id: 'room-test', code: '482913', status: 'PLAYING' } as RoomRecord;
const ok = { ok: true };

/** The second night, with the pack awake. p1, p2 and p3 are in it. */
function hunt(roles = ['werewolf', 'werewolf', 'alpha_wolf', 'minion', 'seer', V, V, V]): GameState {
  const state = customGame(roles, { start: 'night2' });
  setStep(state, 'pack');
  return state;
}
const pick = (state: GameState, actorId: string, targetId: string | null, choice?: string) =>
  submitNightAction(state, actorId, { kind: 'pack', targetId, ...(choice && { choice }) });
const prompt = (state: GameState, id: string) => buildPlayerView(room, state, id, [])!.nightPrompt;
const council = (state: GameState, id: string) =>
  prompt(state, id)!.pack.map(({ name, choice, targets }) => [name.replace('Player ', ''), choice, targets.map((target) => target.name.replace('Player ', '')).join()].join(' '));

describe('the pack choosing together', () => {
  it('sees at once whom each of them chose, and nobody else does', () => {
    const state = hunt();
    expect(council(state, 'p1')).toEqual(['1  ', '2  ', '3  ']);
    expect(pick(state, 'p2', 'p6')).toEqual(ok);
    for (const wolf of ['p1', 'p2', 'p3']) expect(council(state, wolf)).toEqual(['1  ', '2 hunt 6', '3  ']);
    for (const other of ['p4', 'p5', 'p6']) {
      expect(prompt(state, other)).toBeNull();
      expect(JSON.stringify(buildPlayerView(room, state, other, []))).not.toContain('"hunt"');
    }
  });

  it('is done when all want the same, and open again when someone changes their mind', () => {
    const state = hunt();
    const status = () => currentStep(state.night!)!.status;
    pick(state, 'p1', 'p6');
    pick(state, 'p2', 'p7');
    pick(state, 'p3', 'p6');
    expect(status()).toBe('waiting');
    expect(prompt(state, 'p1')!.packAgreed).toBe(false);
    expect(pick(state, 'p2', 'p6')).toEqual(ok);
    expect(status()).toBe('done');
    expect(prompt(state, 'p1')!.packAgreed).toBe(true);
    expect(state.night!.packTargets).toEqual(['p6']);

    // The Alpha Wolf may turn the victim instead, which is still the same victim.
    state.night!.steps.find(({ kind }) => kind === 'pack')!.meta = { alphaCanConvert: true };
    expect(pick(state, 'p3', 'p6', 'convert')).toEqual(ok);
    expect(status()).toBe('done');
    expect(council(state, 'p1')).toEqual(['1 hunt 6', '2 hunt 6', '3 convert 6']);

    pick(state, 'p1', 'p8');
    expect(status()).toBe('waiting');
  });

  it('offers only the Alpha Wolf to turn the victim, as nobody else may', () => {
    const state = hunt(['werewolf', 'alpha_wolf', V, V, V, V, V]);
    currentStep(state.night!)!.meta = { alphaCanConvert: true };
    expect(prompt(state, 'p1')!.alphaCanConvert).toBe(false);
    expect(pick(state, 'p1', 'p4', 'convert').ok).toBe(false);
    expect(prompt(state, 'p2')!.alphaCanConvert).toBe(true);
    expect(pick(state, 'p2', 'p4', 'convert')).toEqual(ok);
  });

  it('can be cut short: most votes count, and in a tie whoever chose first decides', () => {
    const tie = hunt(['werewolf', 'werewolf', V, V, V, V, V]);
    pick(tie, 'p2', 'p5');
    pick(tie, 'p1', 'p4');
    advanceNightStep(tie);
    expect(tie.night!.packTargets).toEqual(['p5']);
    const step = tie.night!.steps.find(({ kind }) => kind === 'pack')!;
    expect(step.status).toBe('done');
    expect(tie.log.some(({ type }) => type === 'night.skipped')).toBe(false);

    const most = hunt();
    pick(most, 'p1', 'p6');
    pick(most, 'p2', 'p7');
    pick(most, 'p3', 'p7');
    advanceNightStep(most);
    expect(most.night!.packTargets).toEqual(['p7']);
  });

  it('can agree to spare everyone, and does not wait for a wolf who is out', () => {
    const state = hunt();
    pick(state, 'p1', null, 'skip');
    pick(state, 'p2', 'p6');
    state.players[1]!.alive = false;
    expect(pick(state, 'p3', null, 'skip')).toEqual(ok);
    expect(council(state, 'p1')).toEqual(['1 skip ', '3 skip ']);
    expect(currentStep(state.night!)!.status).toBe('done');
    expect(state.night!.packTargets).toEqual([]);
  });

  it('agrees when the one who wanted something else leaves the game', () => {
    const state = hunt(['werewolf', 'werewolf', V, V, V, V, V]);
    pick(state, 'p2', 'p5');
    pick(state, 'p1', 'p4');
    expect(overrideKill(state, 'p2').ok).toBe(true);
    expect(prompt(state, 'p1')).toMatchObject({ packAgreed: true });
    advanceNightStep(state);
    expect(state.night!.packTargets).toEqual(['p4']);
  });

  it('shows no council on the first night, and the moderator when the pack is torn', () => {
    const first = customGame(['werewolf', 'werewolf', V, V, V, V], { start: 'night1' });
    setStep(first, 'pack');
    expect(prompt(first, 'p1')).toMatchObject({ identify: true, pack: [], packAgreed: false });

    const state = hunt(['werewolf', 'werewolf', V, V, V, V, V]);
    pick(state, 'p1', 'p4');
    pick(state, 'p2', 'p5');
    const step = buildModeratorView(room, state, [], [], false).night!.steps.find(({ kind }) => kind === 'pack')!;
    expect(step).toMatchObject({ status: 'waiting', submittedCount: 2, actorCount: 2 });
    expect(step.actions.map(({ actorName, targetName }) => `${actorName} ${targetName}`)).toEqual(['Player 1 Player 4', 'Player 2 Player 5']);
  });
});

describe('a role that changes while the pack chooses', () => {
  const packStep = (state: GameState) => state.night!.steps.find(({ kind }) => kind === 'pack')!;
  const shown = (state: GameState) => buildModeratorView(room, state, [], [], false).night!;
  const WOLVES = ['werewolf', 'werewolf', 'werewolf', V, V, V, V, V, V];

  it('hides the pack from someone who leaves it, and takes their vote away', () => {
    const state = hunt(WOLVES);
    pick(state, 'p1', 'p5');
    pick(state, 'p2', 'p6');
    expect(overrideSetRole(state, 'p1', 'revealer')).toEqual(ok);

    expect(prompt(state, 'p1')).toBeNull();
    expect(buildPlayerView(room, state, 'p1', [])!.nightWait).not.toBeNull();
    expect(JSON.stringify(buildPlayerView(room, state, 'p1', []))).not.toContain('"hunt"');
    expect(pick(state, 'p1', 'p5').ok).toBe(false);
    expect(council(state, 'p2')).toEqual(['2 hunt 6', '3  ']);

    expect(shown(state).packTargets).toEqual(['p6']);
    const step = shown(state).steps.find(({ kind }) => kind === 'pack')!;
    expect(step).toMatchObject({ status: 'waiting', actorIds: ['p2', 'p3'], submittedCount: 1, actorCount: 2 });
    expect(step.actions.map(({ actorId }) => actorId)).toEqual(['p2']);
    // In a tie whoever chose first would decide. That was p1, who has no say any more.
    pick(state, 'p3', 'p7');
    advanceNightStep(state);
    expect(state.night!.packTargets).toEqual(['p6']);
  });

  it('does not wait for them, whether they had chosen or not', () => {
    const silent = hunt(WOLVES);
    pick(silent, 'p1', 'p5');
    pick(silent, 'p2', 'p5');
    expect(packStep(silent).status).toBe('waiting');
    overrideSetRole(silent, 'p3', V);
    expect(packStep(silent).status).toBe('done');
    expect(prompt(silent, 'p1')!.packAgreed).toBe(true);

    const torn = hunt(WOLVES);
    for (const [wolf, victim] of [['p1', 'p5'], ['p2', 'p5'], ['p3', 'p6']] as const) pick(torn, wolf, victim);
    expect(packStep(torn).status).toBe('waiting');
    overrideSetRole(torn, 'p3', V);
    expect(packStep(torn).status).toBe('done');

    const alone = hunt(['werewolf', V, V, V, V, V]);
    pick(alone, 'p1', 'p3');
    overrideSetRole(alone, 'p1', V);
    expect(packStep(alone).status).toBe('done');
    advanceNightStep(alone);
    expect(alone.night!.packTargets).toEqual([]);
  });

  it('hides the pack in a game saved after the change, with them still in the step', () => {
    const state = hunt(WOLVES);
    pick(state, 'p2', 'p5');
    state.players[0]!.role = V;
    const saved = JSON.parse(JSON.stringify(state)) as GameState;
    expect(packStep(saved).actorIds).toContain('p1');
    expect(prompt(saved, 'p1')).toBeNull();
    expect(council(saved, 'p2')).toEqual(['2 hunt 5', '3  ']);
  });

  it('keeps a wolf who becomes another wolf, and asks one who is changed back to choose again', () => {
    const state = hunt(WOLVES);
    for (const wolf of ['p1', 'p2', 'p3']) pick(state, wolf, 'p5');
    overrideSetRole(state, 'p1', 'wolf_cub');
    expect(council(state, 'p1')).toEqual(['1 hunt 5', '2 hunt 5', '3 hunt 5']);
    expect(packStep(state).status).toBe('done');

    overrideSetRole(state, 'p1', V);
    expect(packStep(state).status).toBe('done');
    overrideSetRole(state, 'p1', 'werewolf');
    expect(council(state, 'p1')).toEqual(['1  ', '2 hunt 5', '3 hunt 5']);
    expect(packStep(state).status).toBe('waiting');
    expect(pick(state, 'p1', 'p5')).toEqual(ok);
    expect(packStep(state).status).toBe('done');
  });

  it('does not call someone who is made a werewolf until the next night', () => {
    const state = hunt(WOLVES);
    for (const wolf of ['p1', 'p2', 'p3']) pick(state, wolf, 'p5');
    const before = structuredClone(state.night);
    overrideSetRole(state, 'p9', 'werewolf');
    expect(state.night).toEqual(before);
    expect(prompt(state, 'p9')).toBeNull();
    expect(pick(state, 'p9', 'p5').ok).toBe(false);
    expect(council(state, 'p1')).toEqual(['1 hunt 5', '2 hunt 5', '3 hunt 5']);
  });

  it('leaves the victim alone once the turn of the pack is over', () => {
    const state = hunt(['werewolf', 'werewolf', 'witch', V, V, V, V, V]);
    pick(state, 'p1', 'p5');
    pick(state, 'p2', 'p6');
    advanceNightStep(state);
    expect(prompt(state, 'p3')!.packTargets.map(({ id }) => id)).toEqual(['p5']);
    overrideSetRole(state, 'p1', V);
    advanceNightStep(state);
    expect(state.night!.resolved!.deaths).toEqual(['p5']);
  });
});

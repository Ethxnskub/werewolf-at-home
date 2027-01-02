import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceNightStep, castVote, hunterShoot, nominate, overrideKill, resolveVote, secondNomination, submitNightAction, tickGame } from '../server/game/engine';
import { currentStep } from '../server/game/helpers';
import type { GameState } from '../server/game/types';
import { chatView } from '../server/chat';
import { voiceSilence } from '../server/voice';
import type { RoomRecord } from '../server/store';
import { buildModeratorView, buildPlayerView, buildSpectatorView } from '../server/views';
import { customGame, rolePlayer } from './testUtils';

// A game that runs itself. The moderator may be one of the players, so besides going on
// without them it must not tell them anything that the others do not know.

const V = 'villager';
const room = { id: 'room-test', code: '482913', status: 'PLAYING', timers: {}, auto: true } as unknown as RoomRecord;

function village(roles: string[], start: 'night1' | 'night2' = 'night2'): GameState {
  const state = customGame(roles, { start });
  state.settings.auto = true;
  return state;
}

/** Lets this much time pass, with a look at the clock every second as the phones do. */
function wait(state: GameState, seconds: number): void {
  for (let second = 0; second < seconds; second += 1) {
    vi.setSystemTime(Date.now() + 1000);
    tickGame(state);
  }
}
/** Nobody has anything more to say tonight. */
function skipNight(state: GameState): void {
  while (isNight(state)) advanceNightStep(state);
}
const isNight = ({ phase }: GameState) => phase === 'NIGHT';
const open = (state: GameState) => currentStep(state.night)?.kind;
const host = (state: GameState) => buildModeratorView(room, state, [], [], true);

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

describe('a game that runs itself', () => {
  it('calls the next role a moment after the open one has chosen', () => {
    const state = village(['bodyguard', 'werewolf', 'werewolf', 'seer', V, V, V]);
    expect(open(state)).toBe('bodyguard');
    wait(state, 20);
    expect(open(state)).toBe('bodyguard');
    submitNightAction(state, 'p1', { kind: 'bodyguard', targetId: 'p5' });
    wait(state, 2);
    expect(open(state)).toBe('bodyguard');
    wait(state, 4);
    expect(open(state)).toBe('pack');

    // The pack has to agree, and can still change its mind while it does.
    submitNightAction(state, 'p2', { kind: 'pack', targetId: 'p6' });
    submitNightAction(state, 'p3', { kind: 'pack', targetId: 'p7' });
    wait(state, 10);
    expect(open(state)).toBe('pack');
    submitNightAction(state, 'p3', { kind: 'pack', targetId: 'p6' });
    wait(state, 2);
    submitNightAction(state, 'p3', { kind: 'pack', targetId: 'p7' });
    wait(state, 10);
    expect(open(state)).toBe('pack');
    submitNightAction(state, 'p2', { kind: 'pack', targetId: 'p7' });
    wait(state, 5);
    expect(open(state)).toBe('seer');
  });

  it('does not wait for ever, and opens the day after everyone had time to read', () => {
    const state = village(['werewolf', 'seer', V, V, V, V]);
    submitNightAction(state, 'p1', { kind: 'pack', targetId: 'p3' });
    wait(state, 5);
    expect(open(state)).toBe('seer');
    // The Seer has left their phone in the kitchen.
    wait(state, 50);
    expect(open(state)).toBe('seer');
    wait(state, 10);
    expect(state.phase).toBe('DAWN_REVIEW');
    wait(state, 5);
    expect(state.phase).toBe('DAWN_REVIEW');
    wait(state, 10);
    expect(state.phase).toBe('DAY');
    expect(state.players[2]!.alive).toBe(false);
  });

  it('uses the time the room has chosen, and tells only whoever it concerns', () => {
    const state = village(['werewolf', 'seer', V, V, V, V]);
    state.settings.timers = { day: 600, nomination: 45, vote: 60, turn: 30, away: 180 };
    const deadline = state.night!.openedAt! + 30_000;
    expect(buildPlayerView(room, state, 'p1', [])!.nightPrompt!.deadline).toBe(deadline);
    wait(state, 32);
    expect(open(state)).toBe('seer');
    state.settings.auto = false;
    expect(buildPlayerView(room, state, 'p2', [])!.nightPrompt!.deadline).toBeNull();
    wait(state, 500);
    expect(open(state)).toBe('seer');
  });

  it('goes on without a Hunter who does not shoot', () => {
    const state = village(['hunter', 'werewolf', V, V, V, V, V]);
    skipNight(state);
    wait(state, 14);
    nominate(state, 'p3', 'p1');
    secondNomination(state, 'p4');
    for (const id of ['p2', 'p3', 'p4', 'p5', 'p6', 'p7']) castVote(state, id, 'die');
    resolveVote(state);
    expect(state.pendingHunterShot?.hunterId).toBe('p1');
    wait(state, 50);
    expect(state.pendingHunterShot).not.toBeNull();
    wait(state, 12);
    expect(state.pendingHunterShot).toBeNull();
    expect(state.phase).toBe('NIGHT');
  });

  it('plays whole games to their end without anyone at the console', () => {
    for (let seed = 0; seed < 12; seed += 1) {
      const state = village(['werewolf', 'werewolf', 'seer', 'witch', 'hunter', 'bodyguard', 'ghost', 'drunk', V, V], 'night1');
      let seconds = 0;
      for (; state.phase !== 'ENDED' && seconds < 20_000; seconds += 1) {
        wait(state, 1);
        // Some of them do something now and then.
        const step = currentStep(state.night);
        const actor = state.phase === 'NIGHT' && step?.actorIds[(seconds + seed) % step.actorIds.length];
        if (actor && seconds % 3 === 0) submitNightAction(state, actor, step.meta?.identify ? { kind: step.kind, choice: 'identify' } : { kind: step.kind, targetId: step.legalTargets[(seconds * 7 + seed) % Math.max(1, step.legalTargets.length)], choice: step.kind === 'witch' ? 'kill' : undefined });
        if (state.pendingHunterShot && seconds % 2) hunterShoot(state, state.pendingHunterShot.hunterId, null);
      }
      expect(state.phase, `game ${seed} after ${seconds} seconds`).toBe('ENDED');
    }
  });
});

describe('a moderator who plays along', () => {
  const secrets = ['werewolf', 'Werewolf', 'seer', 'Seer', 'mayor', 'Mayor', 'bodyguard', 'cupid'];

  it('reads nothing at the console that a player could not know', () => {
    const state = village(['werewolf', 'werewolf', 'seer', 'bodyguard', 'mayor', 'cupid', V, V]);
    state.lovers = ['p1', 'p5'];
    state.cultMembers = ['p3'];
    state.pendingVampireKill = { targetId: 'p8', round: 2, byIds: ['p1'] };
    submitNightAction(state, 'p4', { kind: 'bodyguard', targetId: 'p3' });
    advanceNightStep(state);
    submitNightAction(state, 'p1', { kind: 'pack', targetId: 'p7' });
    const check = () => {
      const { roleCounts: _everyoneKnows, progress: _label, ...view } = host(state);
      const text = JSON.stringify(view);
      for (const secret of secrets) expect(text).not.toContain(secret);
      expect(view).toMatchObject({ night: null, log: [], lovers: null, cultMemberIds: [], amulet: null, pendingVampireKill: null, history: [], canUndo: false });
      return view;
    };
    check();
    // The pack's turn is only called "Night", as it is for everyone else.
    expect(host(state).progress).toMatchObject({ stepIndex: 1, labelEn: 'Night' });

    submitNightAction(state, 'p2', { kind: 'pack', targetId: 'p7' });
    skipNight(state);
    expect(check().dawn?.deaths.map(({ id }) => id)).toEqual(['p7']);
    wait(state, 14);
    nominate(state, 'p4', 'p1');
    secondNomination(state, 'p5');
    castVote(state, 'p5', 'die');
    castVote(state, 'p4', 'live');
    const { nomination } = check().day!;
    // Who still has to vote is no secret. What they chose, and that one of them counts twice, is.
    expect(nomination).toMatchObject({ votes: {}, voteWeights: {}, tally: { live: 0, die: 0 } });
    expect(nomination!.eligibleVoters.filter(({ hasVoted }) => hasVoted).map(({ id }) => id)).toEqual(['p4', 'p5']);
    expect(new Set(nomination!.eligibleVoters.map(({ voteWeight }) => voteWeight))).toEqual(new Set([1]));
  });

  it('sees the roles of the dead where everyone does, and all of them at the end', () => {
    const state = village(['werewolf', 'seer', V, V, V, V]);
    overrideKill(state, 'p2');
    expect(host(state).players[1]).toMatchObject({ role: 'seer' });
    state.settings.revealOnDeath = false;
    expect(host(state).players[1]).toMatchObject({ role: null });
    overrideKill(state, 'p1');
    expect(state.phase).toBe('ENDED');
    expect(host(state).players.map(({ role }) => role)).toEqual(['werewolf', 'seer', V, V, V, V]);
    expect(host(state).log.length).toBeGreaterThan(0);
  });

  it('neither reads the pack nor writes or talks as the moderator', () => {
    const state = village(['werewolf', 'seer', V, V, V, V]);
    const message = { id: 'm', channel: 'wolves' as const, senderId: 'p1', name: 'A', text: 'Tonight the Seer', at: 1 };
    const chat = chatView(state, { role: 'moderator' }, { all: [], wolves: [message], dead: [] }, []);
    expect(chat).toMatchObject({ messages: [], write: [], closed: 'playing' });
    expect(voiceSilence('moderator', state)).toBe('playing');
    expect(voiceSilence('player', state, { id: 'p3', voiceMuted: false })).toBe('quiet');
    state.settings.auto = false;
    expect(chatView(state, { role: 'moderator' }, { all: [], wolves: [message], dead: [] }, []).messages).toHaveLength(1);
    expect(voiceSilence('moderator', state)).toBeNull();
    expect(voiceSilence('player', state, { id: 'p3', voiceMuted: false })).toBe('night');
  });

  it('lets everyone read what the Ghost wrote, as nobody reads it out', () => {
    const state = village(['werewolf', 'ghost', V, V, V, V, V], 'night1');
    skipNight(state);
    wait(state, 14);
    wait(state, 601);
    while (open(state) !== 'ghost') advanceNightStep(state);
    expect(submitNightAction(state, rolePlayer(state, 'ghost').id, { kind: 'ghost', text: 'look left' }).ok).toBe(true);
    const read = () => [host(state).letter, buildPlayerView(room, state, 'p3', [])!.letter, buildSpectatorView(room, state, [], 'pending').letter];
    expect(read()).toEqual([null, null, null]);
    skipNight(state);
    expect(read()).toEqual(['look left', 'look left', 'look left']);
    wait(state, 14);
    expect(state.phase).toBe('DAY');
    expect(read()).toEqual(['look left', 'look left', 'look left']);
    state.settings.auto = false;
    expect(read()).toEqual([undefined, null, null]);
  });
});

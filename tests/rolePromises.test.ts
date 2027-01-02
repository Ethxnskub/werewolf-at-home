import { describe, expect, it, vi } from 'vitest';
import {
  advanceNightStep,
  castVote,
  confirmNight,
  endDay,
  hunterShoot,
  nominate,
  offerSacrifice,
  overrideEndGame,
  overrideKickPlayer,
  overrideKill,
  overrideRevive,
  overrideSetRole,
  resolveVote,
  secondNomination,
  startDay,
  submitNightAction,
  tickGame,
} from '../server/game/engine';
import type { GamePlayer, GameState } from '../server/game/types';
import { winningPlayerIds } from '../server/game/win';
import { buildModeratorView } from '../server/views/moderator';
import { buildPlayerView } from '../server/views/player';
import type { RoomRecord } from '../server/store';
import { customGame, finishToDawn, rolePlayer, startRound } from './testUtils';

const room = { id: 'room-test', code: '482913', status: 'PLAYING' } as RoomRecord;
const V = 'villager';
const ok = { ok: true };
const WAIT = { ok: false, error: 'Wait for the Hunter’s shot first.' };

/** Opens one role's turn and makes its choice. */
function act(state: GameState, role: string, choice: object, kind = role): { ok: boolean; error?: string } {
  const index = state.night!.steps.findIndex((step) => step.kind === kind);
  if (index < 0) throw new Error(`${kind} is not called in round ${state.round}`);
  state.night!.currentIndex = index;
  return submitNightAction(state, rolePlayer(state, role).id, { kind, ...choice });
}

function dawn(state: GameState): string[] {
  finishToDawn(state);
  const deaths = [...state.night!.resolved!.deaths];
  confirmNight(state);
  return deaths;
}

function day(roles: string[], round = 2): GameState {
  const state = customGame(roles, { start: 'night2' });
  state.round = round;
  startDay(state);
  return state;
}

/** Puts someone to the vote, which everyone alive but them may then join. */
function accuse(state: GameState, nomineeId: string): void {
  const [first, second] = state.players.filter(({ alive, id }) => alive && id !== nomineeId);
  expect(nominate(state, first!.id, nomineeId)).toEqual(ok);
  expect(secondNomination(state, second!.id)).toEqual(ok);
}

const voteOut = (state: GameState) => {
  for (const { id, role, alive } of [...state.players]) if (alive && state.phase === 'VOTING') castVote(state, id, role === 'pacifist' ? 'live' : 'die');
};

describe('what each role is promised', () => {
  it('the P.I. looks once, on the night they choose', () => {
    const state = customGame(['pi', 'werewolf', V, V, V, V], { start: 'night1' });
    expect(act(state, 'pi', { choice: 'skip' })).toEqual(ok);
    startRound(state, 2);
    expect(act(state, 'pi', { targetId: rolePlayer(state, V).id })).toEqual(ok);
    expect(state.night!.privateResults?.[rolePlayer(state, 'pi').id]?.resultEn).toBe('Werewolf or Vampire nearby');
    startRound(state, 3);
    expect(state.night!.steps.map(({ kind }) => kind)).not.toContain('pi');
  });

  it('the Priest’s blessing holds until it has stopped one night attack', () => {
    const state = customGame(['priest', 'werewolf', V, V, V, V], { start: 'night1' });
    const friend = rolePlayer(state, V);
    expect(act(state, 'priest', { targetId: friend.id })).toEqual(ok);
    expect(dawn(state)).toEqual([]);
    startRound(state, 2);
    act(state, 'werewolf', { targetId: friend.id }, 'pack');
    expect(dawn(state)).toEqual([]);
    startRound(state, 3);
    act(state, 'werewolf', { targetId: friend.id }, 'pack');
    expect(dawn(state)).toEqual([friend.id]);
  });

  it('the Bodyguard may guard someone again after a night without doing so', () => {
    const state = customGame(['bodyguard', 'werewolf', V, V, V, V], { start: 'night2' });
    const friend = rolePlayer(state, V);
    expect(act(state, 'bodyguard', { targetId: friend.id })).toEqual(ok);
    startRound(state, 3);
    expect(act(state, 'bodyguard', { targetId: friend.id }).ok).toBe(false);
    finishToDawn(state);
    startRound(state, 4);
    expect(act(state, 'bodyguard', { targetId: friend.id })).toEqual(ok);
  });

  it('the Old Man does not outlive his night because Werewolves died first', () => {
    const state = customGame(['old_man', 'werewolf', 'werewolf', 'werewolf', V, V, V, V, V], { start: 'night2' });
    expect(dawn(state)).toEqual([]);
    for (const wolf of [0, 1]) rolePlayer(state, 'werewolf', wolf).alive = false;
    startRound(state, 3);
    expect(dawn(state)).toEqual([rolePlayer(state, 'old_man').id]);
    startRound(state, 4);
    expect(dawn(state)).toEqual([]);
  });

  it('the Martyr can die in the place of whoever is voted out', () => {
    const state = day(['martyr', 'werewolf', V, V, V, V, V]);
    const martyr = rolePlayer(state, 'martyr');
    const accused = rolePlayer(state, V, 2);
    accuse(state, accused.id);
    const sees = (id: string) => buildPlayerView(room, state, id, [])!.day!.sacrifice;
    expect(sees(martyr.id)).toEqual({ offered: false });
    expect(state.players.filter(({ id }) => sees(id)).map(({ id }) => id)).toEqual([martyr.id]);
    expect(offerSacrifice(state, rolePlayer(state, V).id, true).ok).toBe(false);
    expect(offerSacrifice(state, martyr.id, true)).toEqual(ok);
    voteOut(state);
    expect([martyr.alive, accused.alive]).toEqual([false, true]);
    expect(state.lastVoteOut).toMatchObject({ playerId: martyr.id, savedId: accused.id });
  });

  it('the Martyr lives when they change their mind, or when the vote fails', () => {
    for (const end of ['taken back', 'vote failed']) {
      const state = day(['martyr', 'werewolf', V, V, V, V, V]);
      const martyr = rolePlayer(state, 'martyr');
      const accused = rolePlayer(state, V, 2);
      accuse(state, accused.id);
      offerSacrifice(state, martyr.id, true);
      if (end === 'taken back') offerSacrifice(state, martyr.id, false);
      if (end === 'vote failed') resolveVote(state);
      else voteOut(state);
      expect([martyr.alive, accused.alive]).toEqual([true, end === 'vote failed']);
    }
  });

  it('the Minion and the Sorcerer win with the Werewolves', () => {
    const state = day(['minion', 'sorcerer', 'werewolf', V, V, V]);
    overrideKill(state, rolePlayer(state, V, 0).id);
    overrideKill(state, rolePlayer(state, V, 1).id);
    overrideKill(state, rolePlayer(state, 'minion').id);
    overrideKill(state, rolePlayer(state, V, 2).id);
    expect(state.winner).toBe('wolf');
    expect(winningPlayerIds(state)).toEqual(['minion', 'sorcerer', 'werewolf'].map((role) => rolePlayer(state, role).id));
  });

  it('the Hoodlum wins only if they are there at the end', () => {
    for (const survives of [true, false]) {
      const state = day(['hoodlum', 'werewolf', V, V, V, V]);
      const hoodlum = rolePlayer(state, 'hoodlum');
      hoodlum.flags.hoodlumChoices = [rolePlayer(state, V, 0).id, rolePlayer(state, V, 1).id];
      overrideKill(state, rolePlayer(state, V, 0).id);
      overrideKill(state, rolePlayer(state, V, 1).id);
      if (!survives) overrideKill(state, hoodlum.id);
      overrideKill(state, rolePlayer(state, 'werewolf').id);
      expect(state.phase).toBe('ENDED');
      expect(winningPlayerIds(state).includes(hoodlum.id)).toBe(survives);
    }
  });

  it('a Tanner who is voted out ends the game, without waiting for anything else', () => {
    const state = day(['tanner', 'hunter', 'werewolf', V, V, V]);
    const tanner = rolePlayer(state, 'tanner');
    state.lovers = [tanner.id, rolePlayer(state, 'hunter').id];
    state.day!.doubleElimination = true;
    accuse(state, tanner.id);
    voteOut(state);
    expect(state).toMatchObject({ phase: 'ENDED', winner: 'tanner', pendingHunterShot: null });
    expect(winningPlayerIds(state)).toEqual([tanner.id]);
  });

  it('a Tanner who dies in any other way loses', () => {
    const ways: Record<string, (state: GameState, tanner: GamePlayer) => void> = {
      'by the moderator': (state, tanner) => void overrideKill(state, tanner.id),
      'by the Hunter': (state, tanner) => {
        overrideKill(state, rolePlayer(state, 'hunter').id);
        expect(hunterShoot(state, rolePlayer(state, 'hunter').id, tanner.id).ok).toBe(true);
      },
      // Their lover was voted out, and not they.
      'of a broken heart': (state, tanner) => {
        const lover = rolePlayer(state, 'seer');
        state.lovers = [tanner.id, lover.id];
        accuse(state, lover.id);
        voteOut(state);
      },
    };
    for (const [way, kill] of Object.entries(ways)) {
      const state = day(['tanner', 'hunter', 'seer', 'werewolf', V, V, V, V]);
      const tanner = rolePlayer(state, 'tanner');
      kill(state, tanner);
      expect(tanner.alive, way).toBe(false);
      expect(state.phase, way).not.toBe('ENDED');
      overrideKill(state, rolePlayer(state, 'werewolf').id);
      expect(state, way).toMatchObject({ phase: 'ENDED', winner: 'village', winners: ['village'] });
      expect(winningPlayerIds(state), way).not.toContain(tanner.id);
    }
  });

  it('a Tanner the pack kills loses, and a game from before this rule ends by it as well', () => {
    const state = customGame(['tanner', 'werewolf', V, V, V, V], { start: 'night2' });
    act(state, 'werewolf', { targetId: rolePlayer(state, 'tanner').id }, 'pack');
    expect(dawn(state)).toEqual([rolePlayer(state, 'tanner').id]);
    // What such a game still has saved.
    Object.assign(state, { extraWinners: ['tanner'] });
    accuse(state, rolePlayer(state, 'werewolf').id);
    voteOut(state);
    expect(state).toMatchObject({ phase: 'ENDED', winner: 'village', winners: ['village'] });
    expect(winningPlayerIds(state)).not.toContain(rolePlayer(state, 'tanner').id);
  });

  it('only the Tanner who was voted out wins, and not a Doppelganger who has just become one', () => {
    const state = day(['tanner', 'doppelganger', 'werewolf', V, V, V]);
    const [tanner, double] = [rolePlayer(state, 'tanner'), rolePlayer(state, 'doppelganger')];
    double.flags.doppelTarget = tanner.id;
    accuse(state, tanner.id);
    voteOut(state);
    expect(double.role).toBe('tanner');
    expect(state.winner).toBe('tanner');
    expect(winningPlayerIds(state)).toEqual([tanner.id]);
  });

  it('a Tanner whose place the Martyr takes has to go on', () => {
    const state = day(['tanner', 'martyr', 'werewolf', V, V, V, V]);
    const tanner = rolePlayer(state, 'tanner');
    accuse(state, tanner.id);
    offerSacrifice(state, rolePlayer(state, 'martyr').id, true);
    voteOut(state);
    expect(tanner.alive).toBe(true);
    expect(state).toMatchObject({ phase: 'NIGHT', winner: null });
  });

  it('a Tanner who is brought back to life has not won', () => {
    const state = day(['tanner', 'werewolf', V, V, V]);
    const tanner = rolePlayer(state, 'tanner');
    overrideKill(state, tanner.id);
    overrideRevive(state, tanner.id);
    overrideKill(state, rolePlayer(state, 'werewolf').id);
    expect(winningPlayerIds(state)).not.toContain(tanner.id);
  });

  it('the Ghost still writes when a Doppelganger has become one too', () => {
    const state = customGame(['doppelganger', 'ghost', 'werewolf', V, V, V], { start: 'night1' });
    act(state, 'doppelganger', { targetId: rolePlayer(state, 'ghost').id });
    dawn(state);
    startRound(state, 2);
    const step = state.night!.steps.find(({ kind }) => kind === 'ghost');
    expect(step?.actorIds).toEqual([state.players[1]!.id]);
  });
});

describe('a Hunter who dies', () => {
  const ROLES = ['hunter', 'vampire', V, V, V, V, V, V];
  const marked = (state: GameState) => {
    state.pendingVampireKill = { targetId: rolePlayer(state, 'hunter').id, round: state.round };
  };

  it('in the middle of a nomination does not take the vote away', () => {
    const state = day(ROLES);
    marked(state);
    const accused = rolePlayer(state, V, 4);
    accuse(state, accused.id);
    expect(state.phase).toBe('VOTING');
    // Nothing moves before the shot, not even the clock.
    expect(castVote(state, accused.id, 'live')).toEqual(WAIT);
    expect(tickGame(state, Date.now() + 3_600_000)).toBe(false);
    expect(hunterShoot(state, rolePlayer(state, 'hunter').id, rolePlayer(state, V, 5).id)).toEqual(ok);
    expect(state.phase).toBe('VOTING');
    voteOut(state);
    expect(accused.alive).toBe(false);
    expect(state).toMatchObject({ phase: 'NIGHT', round: 3 });
  });

  it('by shooting the nominee ends that nomination, not the day', () => {
    const state = day(ROLES);
    marked(state);
    const accused = rolePlayer(state, V, 4);
    accuse(state, accused.id);
    hunterShoot(state, rolePlayer(state, 'hunter').id, accused.id);
    expect(state).toMatchObject({ phase: 'DAY', round: 2 });
    expect(state.day!.nomination).toBeNull();
  });

  it('when the day ends is followed by the night, not by the same day again', () => {
    const state = day(ROLES);
    marked(state);
    endDay(state);
    expect(state.pendingHunterShot).not.toBeNull();
    expect(nominate(state, rolePlayer(state, V).id, rolePlayer(state, V, 1).id)).toEqual(WAIT);
    hunterShoot(state, rolePlayer(state, 'hunter').id, null);
    expect(state).toMatchObject({ phase: 'NIGHT', round: 3 });
  });

  it('keeps the shot, and can try again, after choosing someone who is out', () => {
    const state = day(ROLES);
    const [hunter, gone] = [rolePlayer(state, 'hunter'), rolePlayer(state, V)];
    gone.alive = false;
    overrideKill(state, hunter.id);
    expect(hunterShoot(state, hunter.id, gone.id).ok).toBe(false);
    expect(hunterShoot(state, hunter.id, rolePlayer(state, V, 1).id)).toEqual(ok);
  });

  for (const how of ['kicked', 'revived'] as const) {
    it(`does not hold up the game once ${how}`, () => {
      const state = customGame(ROLES, { start: 'night2' });
      const hunter = rolePlayer(state, 'hunter');
      finishToDawn(state);
      state.night!.resolved!.deaths = [hunter.id];
      confirmNight(state);
      expect(state.phase).toBe('DAWN_REVIEW');
      expect(confirmNight(state)).toEqual(WAIT);
      if (how === 'kicked') overrideKickPlayer(state, hunter.id);
      else overrideRevive(state, hunter.id);
      expect(state).toMatchObject({ phase: 'DAY', round: 2, pendingHunterShot: null });
    });
  }

  it('leaves no nomination of someone who is out behind, not even before the shot', () => {
    const nominated = day(ROLES);
    const hunter = rolePlayer(nominated, 'hunter');
    nominate(nominated, rolePlayer(nominated, V).id, hunter.id);
    overrideKill(nominated, hunter.id);
    expect(nominated).toMatchObject({ phase: 'DAY', pendingHunterShot: { hunterId: hunter.id }, day: { nomination: null, nominationDeadline: null } });

    // The one who is shot takes over as Hunter, so another shot is open when they are out.
    const state = day(['hunter', 'doppelganger', 'vampire', V, V, V, V, V]);
    const [first, heir] = [rolePlayer(state, 'hunter'), rolePlayer(state, 'doppelganger')];
    heir.flags.doppelTarget = first.id;
    nominate(state, rolePlayer(state, V).id, heir.id);
    overrideKill(state, first.id);
    expect(state.day!.nomination).not.toBeNull();
    hunterShoot(state, first.id, heir.id);
    expect(state).toMatchObject({ pendingHunterShot: { hunterId: heir.id }, day: { nomination: null } });
  });

  it('does not make the night wait for someone who left before the shot', () => {
    const state = customGame(['hunter', 'werewolf', 'werewolf', 'seer', V, V, V, V], { start: 'night2' });
    const [wolf, other] = [rolePlayer(state, 'werewolf', 0), rolePlayer(state, 'werewolf', 1)];
    act(state, 'werewolf', { targetId: rolePlayer(state, V).id }, 'pack');
    overrideKill(state, rolePlayer(state, 'hunter').id);
    expect(state.pendingHunterShot).not.toBeNull();
    overrideKickPlayer(state, other.id);
    expect(state.night!.steps.find(({ kind }) => kind === 'pack')!.status).toBe('done');
    expect(buildPlayerView(room, state, wolf.id, [])!.nightPrompt!.packAgreed).toBe(true);
  });

  it('ends the game once when leaving it decides who wins', () => {
    const state = day(['hunter', 'vampire', 'vampire', V, V]);
    const hunter = rolePlayer(state, 'hunter');
    overrideKill(state, hunter.id);
    expect(state.phase).toBe('DAY');
    overrideKickPlayer(state, hunter.id);
    expect(state).toMatchObject({ phase: 'ENDED', winner: 'vampire' });
    expect(state.log.filter(({ type }) => type === 'game.ended')).toHaveLength(1);
  });
});

describe('a role that changes during its own turn', () => {
  const prompt = (state: GameState, id: string) => buildPlayerView(room, state, id, [])!.nightPrompt;
  const ROLES = ['werewolf', 'witch', 'magician', 'seer', V, V, V, V];
  const open = (state: GameState, kind: string) => {
    state.night!.currentIndex = state.night!.steps.findIndex((step) => step.kind === kind);
    return state.night!.steps[state.night!.currentIndex]!;
  };

  it.each(['witch', 'magician'])('no longer tells the %s whom the pack attacked', (role) => {
    const state = customGame(ROLES, { start: 'night2' });
    act(state, 'werewolf', { targetId: rolePlayer(state, V).id }, 'pack');
    const { id } = rolePlayer(state, role);
    const step = open(state, role);
    expect(prompt(state, id)!.packTargets).toHaveLength(1);
    expect(overrideSetRole(state, id, V)).toEqual(ok);
    expect(prompt(state, id)).toBeNull();
    expect(submitNightAction(state, id, { kind: role, choice: 'heal' }).ok).toBe(false);
    expect(step.status).toBe('done');
    // Changed back, it is their turn again.
    overrideSetRole(state, id, role);
    expect(prompt(state, id)!.packTargets).toHaveLength(1);
    expect(step.status).toBe('waiting');
    expect(submitNightAction(state, id, { kind: role, choice: 'heal' })).toEqual(ok);
  });

  it('takes the turn away from every other role too, before it opens as well', () => {
    const state = customGame(ROLES, { start: 'night2' });
    const seer = rolePlayer(state, 'seer');
    open(state, 'magician');
    overrideSetRole(state, seer.id, V);
    advanceNightStep(state);
    expect(prompt(state, seer.id)).toBeNull();
    expect(submitNightAction(state, seer.id, { kind: 'seer', targetId: 'p1' }).ok).toBe(false);

    const haunted = customGame(['werewolf', 'ghost', V, V, V, V], { start: 'night1' });
    const ghost = rolePlayer(haunted, 'ghost');
    dawn(haunted);
    startRound(haunted, 2);
    open(haunted, 'ghost');
    expect(prompt(haunted, ghost.id)).not.toBeNull();
    // Out and no Ghost, they see every role, so they may not write to the living any more.
    overrideSetRole(haunted, ghost.id, V);
    expect(prompt(haunted, ghost.id)).toBeNull();
  });

  it('keeps what was chosen, and who chose it, once the turn is over', () => {
    const state = customGame(ROLES, { start: 'night2' });
    act(state, 'werewolf', { targetId: rolePlayer(state, V).id }, 'pack');
    const witch = rolePlayer(state, 'witch');
    act(state, 'witch', { choice: 'heal' });
    advanceNightStep(state);
    overrideSetRole(state, witch.id, V);
    const shown = buildModeratorView(room, state, [], [], false).night!.steps.find(({ kind }) => kind === 'witch')!;
    expect(shown).toMatchObject({ actorIds: [witch.id], submittedCount: 1, status: 'done' });
    expect(dawn(state)).toEqual([]);
  });

  it('leaves the Amulet with whoever holds it', () => {
    const state = customGame(ROLES, { start: 'night2', amuletOn: true, amuletHolderIndex: 4 });
    const holder = state.players[4]!;
    open(state, 'amulet');
    overrideSetRole(state, holder.id, 'mayor');
    expect(submitNightAction(state, holder.id, { kind: 'amulet', targetId: 'p6' })).toEqual(ok);
    expect(state.amulet!.holderId).toBe('p6');
  });
});

describe('someone who leaves in the middle', () => {
  const ROLES = ['seer', 'werewolf', 'werewolf', V, V, V, V, V, V];

  for (const how of ['kicked', 'killed'] as const) {
    const remove = (state: GameState, id: string) => (how === 'kicked' ? overrideKickPlayer(state, id) : overrideKill(state, id));

    it(`of a vote about them (${how}) gives the day back`, () => {
      const state = day(ROLES);
      accuse(state, rolePlayer(state, V, 5).id);
      remove(state, rolePlayer(state, V, 5).id);
      expect(state.phase).toBe('DAY');
      expect(state.day!.nomination).toBeNull();
    });

    it(`of a vote as the last one to vote (${how}) lets it be counted`, () => {
      const state = day(ROLES);
      accuse(state, rolePlayer(state, V, 5).id);
      const last = rolePlayer(state, V, 4);
      for (const { id } of state.players) if (id !== last.id) castVote(state, id, 'live');
      expect(state.phase).toBe('VOTING');
      remove(state, last.id);
      expect(state.phase).toBe('DAY');
    });

    it(`of the night (${how}) is not waited for, and cannot be chosen`, () => {
      const state = customGame(ROLES, { start: 'night2' });
      const [wolf, other] = [rolePlayer(state, 'werewolf', 0), rolePlayer(state, 'werewolf', 1)];
      const victim = rolePlayer(state, V);
      remove(state, victim.id);
      expect(buildPlayerView(room, state, wolf.id, [])!.nightPrompt!.legalTargets.map(({ id }) => id)).not.toContain(victim.id);
      expect(submitNightAction(state, wolf.id, { kind: 'pack', targetId: victim.id }).ok).toBe(false);
      expect(submitNightAction(state, wolf.id, { kind: 'pack', targetId: rolePlayer(state, V, 1).id })).toEqual(ok);
      remove(state, other.id);
      expect(state.night!.steps.find(({ kind }) => kind === 'pack')!.status).toBe('done');
      // The Seer's turn is next, but the Seer is gone.
      remove(state, rolePlayer(state, 'seer').id);
      advanceNightStep(state);
      advanceNightStep(state);
      expect(state.phase).toBe('DAWN_REVIEW');
    });
  }

  it('cannot act any more after dying', () => {
    const state = customGame(ROLES, { start: 'night2' });
    const seer = rolePlayer(state, 'seer');
    state.night!.currentIndex = state.night!.steps.findIndex(({ kind }) => kind === 'seer');
    overrideKill(state, seer.id);
    expect(buildPlayerView(room, state, seer.id, [])!.nightPrompt).toBeNull();
    expect(submitNightAction(state, seer.id, { kind: 'seer', targetId: 'p2' })).toEqual({ ok: false, error: 'You are not awake for this step.' });
  });
});

describe('nominating again', () => {
  it('has to wait ten seconds after the own nomination is over, and only for the one who made it', () => {
    vi.useFakeTimers({ now: 1_900_000_000_000 });
    try {
      const state = day(['werewolf', V, V, V, V]);
      const [ada, ben, cora, dex] = state.players;
      const view = (id: string) => buildPlayerView(room, state, id, [])!.day!;
      const reject = () => {
        for (const voter of state.players) castVote(state, voter.id, 'live');
      };
      nominate(state, ada!.id, cora!.id);
      vi.advanceTimersByTime(20_000);
      secondNomination(state, ben!.id);
      reject();
      expect(state.phase).toBe('DAY');
      expect(nominate(state, ada!.id, dex!.id)).toEqual({ ok: false, error: 'Wait a few seconds before you nominate again.' });
      expect(view(ada!.id)).toMatchObject({ canNominate: true, nominateAfter: Date.now() + 10_000 });
      expect(view(ben!.id).nominateAfter).toBeNull();

      // Someone else can go first, and that does not make the wait any longer.
      vi.advanceTimersByTime(4000);
      expect(nominate(state, ben!.id, dex!.id)).toEqual(ok);
      secondNomination(state, cora!.id);
      reject();
      vi.advanceTimersByTime(6000);
      expect(nominate(state, ben!.id, ada!.id).ok).toBe(false);
      expect(nominate(state, ada!.id, dex!.id)).toEqual(ok);

      // Nobody seconded it: that is over too, once the time is up.
      vi.advanceTimersByTime(46_000);
      tickGame(state, Date.now());
      expect(state.day!.nomination).toBeNull();
      expect(nominate(state, ada!.id, dex!.id).ok).toBe(false);
      vi.advanceTimersByTime(10_000);
      expect(nominate(state, ada!.id, dex!.id)).toEqual(ok);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('who was who', () => {
  it('names the role at the end and the card it was dealt as, and nothing before that', () => {
    const state = day(['werewolf', 'cursed', V, V, V]);
    state.players[1]!.role = 'werewolf';
    const view = () => buildPlayerView(room, state, state.players[2]!.id, [])!;
    expect(view().game).toBeNull();
    expect(JSON.stringify(view())).not.toContain('dealtKey');
    overrideEndGame(state, 'wolf');
    expect(view().game!.allRoles.slice(0, 3)).toMatchObject([
      { roleKey: 'werewolf', dealtKey: 'werewolf' },
      { roleKey: 'werewolf', dealtKey: 'cursed' },
      { roleKey: V, dealtKey: V },
    ]);
  });
});

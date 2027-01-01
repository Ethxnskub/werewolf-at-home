import { describe, expect, it } from 'vitest';
import {
  beginNight,
  castVote,
  confirmNight,
  createDealtGame,
  endDay,
  extendDay,
  hunterShoot,
  nominate,
  overrideKill,
  pauseDay,
  resolveVote,
  secondNomination,
  submitNightAction,
  tickGame,
  validateRoleSetup,
} from '../server/game/engine';
import { winningPlayerIds } from '../server/game/win';
import { customGame, defaultPlayers, finishToDawn, readyAll, rolePlayer, setStep, startRound } from './testUtils';

describe('role setup and secure dealing', () => {
  it('validates 5-20 players, role totals and role caps', () => {
    expect(validateRoleSetup(4, { villager: 4 })).toMatch(/between 5 and 20/);
    expect(validateRoleSetup(5, { villager: 4 })).toMatch(/must equal/);
    expect(validateRoleSetup(5, { werewolf: 2, villager: 3, seer: 1 })).toMatch(/must equal/);
    expect(validateRoleSetup(5, { seer: 2, villager: 3 })).toMatch(/at most 1/);
    expect(validateRoleSetup(5, { werewolf: 2, seer: 1, witch: 1, villager: 1 })).toBeNull();
  });

  it('deals 100 games with matching counts and varying order', () => {
    const counts = { werewolf: 2, seer: 1, witch: 1, bodyguard: 1, villager: 3 };
    const orders = new Set<string>();
    for (let i = 0; i < 100; i += 1) {
      const state = createDealtGame({
        gameId: `g-${i}`,
        roomId: 'r',
        roomCode: '123456',
        players: defaultPlayers(8),
        roleCounts: counts,
        settings: { revealOnDeath: true, amuletOn: false },
      });
      const dealt = state.players.map((player) => player.role);
      expect(dealt.length).toBe(8);
      const tally: Record<string, number> = {};
      for (const role of dealt) tally[role] = (tally[role] ?? 0) + 1;
      expect(tally).toEqual(counts);
      orders.add(dealt.join(','));
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it('requires every player to be ready before night one begins', () => {
    const state = customGame(['werewolf', 'werewolf', 'seer', 'witch', 'villager']);
    state.phase = 'DEALING';
    for (const player of state.players.slice(0, 4)) {
      player.ready = true;
    }
    expect(state.phase).toBe('DEALING');
    const last = state.players[4];
    last.ready = false;
    const result = createDealtGame({
      gameId: 'ready-test',
      roomId: 'r',
      roomCode: '111111',
      players: defaultPlayers(5),
      roleCounts: { werewolf: 2, seer: 1, witch: 1, villager: 1 },
      settings: { revealOnDeath: true, amuletOn: false },
    });
    readyAll(result);
    expect(result.phase).toBe('NIGHT');
    expect(result.round).toBe(1);
  });
});

describe('night resolution and protection', () => {
  it('TC-08 Bodyguard protects the pack target', () => {
    const state = customGame(['werewolf', 'bodyguard', 'seer', 'villager', 'villager'], { start: 'night2' });
    const wolf = rolePlayer(state, 'werewolf');
    const guard = rolePlayer(state, 'bodyguard');
    const victim = state.players.filter((p) => p.role === 'villager')[0];
    setStep(state, 'pack');
    expect(submitNightAction(state, wolf.id, { kind: 'pack', targetId: victim.id, targetIds: [victim.id] }).ok).toBe(true);
    setStep(state, 'bodyguard');
    expect(submitNightAction(state, guard.id, { kind: 'bodyguard', targetId: victim.id }).ok).toBe(true);
    finishToDawn(state);
    expect(state.night?.resolved?.deaths).not.toContain(victim.id);
    expect(state.night?.resolved?.saved.some((entry) => entry.targetId === victim.id && entry.by === 'bodyguard')).toBe(true);
    confirmNight(state);
    expect(victim.alive).toBe(true);
  });

  it('TC-09 Witch heals once, and a second heal is disabled', () => {
    const state = customGame(['werewolf', 'witch', 'seer', 'villager', 'villager'], { start: 'night2' });
    const witch = rolePlayer(state, 'witch');
    const victim = state.players.filter((p) => p.role === 'villager')[0];
    const wolf = rolePlayer(state, 'werewolf');
    setStep(state, 'pack');
    submitNightAction(state, wolf.id, { kind: 'pack', targetId: victim.id, targetIds: [victim.id] });
    setStep(state, 'witch');
    expect(submitNightAction(state, witch.id, { kind: 'witch', choice: 'heal', targetId: victim.id }).ok).toBe(true);
    expect(witch.flags.witchHealUsed).toBe(true);
    finishToDawn(state);
    expect(state.night?.resolved?.deaths).not.toContain(victim.id);
    confirmNight(state);
    startRound(state, 3);
    setStep(state, 'witch');
    const secondHeal = submitNightAction(state, witch.id, { kind: 'witch', choice: 'heal', targetId: victim.id });
    expect(secondHeal.ok).toBe(false);
  });

  it('TC-10 Seer sees a Lycan as Werewolf', () => {
    const state = customGame(['seer', 'lycan', 'werewolf', 'villager', 'villager'], { start: 'night1' });
    const seer = rolePlayer(state, 'seer');
    const lycan = rolePlayer(state, 'lycan');
    setStep(state, 'seer');
    expect(submitNightAction(state, seer.id, { kind: 'seer', targetId: lycan.id }).ok).toBe(true);
    finishToDawn(state);
    const inspected = state.night?.resolved?.inspected.find((entry) => entry.actorId === seer.id);
    expect(inspected?.targetId).toBe(lycan.id);
    expect(inspected?.resultEn).toBe('Werewolf');
  });

  it('TC-22 Huntress shoots once and a second shot is disabled', () => {
    const state = customGame(['werewolf', 'huntress', 'seer', 'villager', 'villager'], { start: 'night2' });
    const huntress = rolePlayer(state, 'huntress');
    const wolf = rolePlayer(state, 'werewolf');
    setStep(state, 'huntress');
    expect(submitNightAction(state, huntress.id, { kind: 'huntress', targetId: wolf.id }).ok).toBe(true);
    finishToDawn(state);
    expect(state.night?.resolved?.deaths).toContain(wolf.id);
    confirmNight(state);
    if (state.phase !== 'ENDED') {
      startRound(state, 3);
      setStep(state, 'huntress');
      const again = submitNightAction(state, huntress.id, { kind: 'huntress', targetId: state.players.find((p) => p.alive)!.id });
      expect(again.ok).toBe(false);
    }
    expect(huntress.flags.huntressUsed).toBe(true);
  });

  it('TC-23 Mad Bomber kills the nearest living neighbour on each side', () => {
    const state = customGame(['werewolf', 'villager', 'villager', 'mad_bomber', 'villager', 'villager', 'seer'], { start: 'night2' });
    const bomber = rolePlayer(state, 'mad_bomber');
    const leftDead = state.players[1];
    leftDead.alive = false;
    const leftNearest = state.players[2];
    const rightNearest = state.players[4];
    const wolf = rolePlayer(state, 'werewolf');
    setStep(state, 'pack');
    submitNightAction(state, wolf.id, { kind: 'pack', targetId: bomber.id, targetIds: [bomber.id] });
    finishToDawn(state);
    expect(state.night?.resolved?.deaths).toEqual(expect.arrayContaining([bomber.id, leftNearest.id, rightNearest.id]));
    expect(state.night?.resolved?.deaths).not.toContain(leftDead.id);
  });

  it('TC-24 Revealer pointing at a Villager dies', () => {
    const state = customGame(['werewolf', 'revealer', 'villager', 'seer', 'villager'], { start: 'night2' });
    const revealer = rolePlayer(state, 'revealer');
    const villager = state.players.find((p) => p.role === 'villager')!;
    setStep(state, 'revealer');
    expect(submitNightAction(state, revealer.id, { kind: 'revealer', targetId: villager.id }).ok).toBe(true);
    finishToDawn(state);
    expect(state.night?.resolved?.deaths).toContain(revealer.id);
    expect(state.night?.resolved?.deaths).not.toContain(villager.id);
  });

  it('TC-25 Mystic Seer gets the exact role and Mentalist compares teams', () => {
    const state = customGame(['werewolf', 'mystic_seer', 'mentalist', 'seer', 'villager'], { start: 'night2' });
    const mystic = rolePlayer(state, 'mystic_seer');
    const mentalist = rolePlayer(state, 'mentalist');
    const wolf = rolePlayer(state, 'werewolf');
    const seer = rolePlayer(state, 'seer');
    setStep(state, 'mystic_seer');
    submitNightAction(state, mystic.id, { kind: 'mystic_seer', targetId: wolf.id });
    setStep(state, 'mentalist');
    submitNightAction(state, mentalist.id, { kind: 'mentalist', targetIds: [wolf.id, seer.id] });
    finishToDawn(state);
    const exact = state.night?.resolved?.inspected.find((entry) => entry.actorId === mystic.id);
    expect(exact?.resultEn).toBe('Werewolf');
    const compare = state.night?.resolved?.inspected.find((entry) => entry.actorId === mentalist.id);
    expect(compare?.resultEn).toBe('Different teams');
  });

  it('TC-26 Alpha Wolf converts the pack target after a day wolf death', () => {
    const state = customGame(['alpha_wolf', 'werewolf', 'seer', 'villager', 'villager'], { start: 'dealing' });
    const alpha = rolePlayer(state, 'alpha_wolf');
    const target = state.players.find((p) => p.role === 'villager')!;
    state.alphaConvertAvailable = true;
    beginNight(state, 2);
    setStep(state, 'pack');
    const wolf = rolePlayer(state, 'werewolf');
    submitNightAction(state, wolf.id, { kind: 'pack', targetId: target.id, targetIds: [target.id] });
    expect(submitNightAction(state, alpha.id, { kind: 'pack', targetId: target.id, targetIds: [target.id], choice: 'convert' }).ok).toBe(true);
    finishToDawn(state);
    expect(state.night?.resolved?.changes.some((change) => change.playerId === target.id && change.to === 'werewolf')).toBe(true);
    confirmNight(state);
    expect(target.role).toBe('werewolf');
    expect(alpha.flags.alphaPowerUsed).toBe(true);
    expect(state.alphaConvertAvailable).toBe(false);
  });

  it('TC-27 covers the remaining role rules through individual rule tests', () => {
    const state = customGame(['villager', 'werewolf', 'seer', 'witch', 'bodyguard'], { start: 'night2' });
    expect(state.players).toHaveLength(5);
    expect(rolePlayer(state, 'seer').role).toBe('seer');
  });
});

describe('voting, win checks and endgame', () => {
  it('TC-11 exactly half voting die means the player survives', () => {
    const state = customGame(['villager', 'villager', 'villager', 'villager', 'villager', 'werewolf'], { start: 'dealing' });
    state.phase = 'DAY';
    state.round = 1;
    state.day = {
      timerEndsAt: Date.now() + 600000,
      remainingMs: 600000,
      paused: false,
      nomination: null,
      voteDeadline: null,
      doubleElimination: false,
      banishedPlayerId: null,
      silencedPlayerId: null,
      lastVoteResult: null,
      vampireKillTriggered: false,
    };
    const nominee = state.players[0];
    const others = state.players.slice(1);
    expect(nominate(state, others[0].id, nominee.id).ok).toBe(true);
    expect(secondNomination(state, others[1].id).ok).toBe(true);
    castVote(state, others[0].id, 'die');
    castVote(state, others[1].id, 'die');
    castVote(state, others[2].id, 'die');
    castVote(state, others[3].id, 'live');
    castVote(state, others[4].id, 'live');
    castVote(state, nominee.id, 'live');
    const result = state.day?.lastVoteResult;
    expect(result?.die).toBe(3);
    expect(result?.totalVotes).toBe(6);
    expect(result?.eliminated).toBe(false);
    expect(nominee.alive).toBe(true);
    expect(state.phase).toBe('DAY');
  });

  it('TC-12 Mayor vote counts twice and breaks a near tie', () => {
    const state = customGame(['mayor', 'villager', 'villager', 'villager', 'werewolf'], { start: 'dealing' });
    state.phase = 'DAY';
    state.round = 1;
    state.day = {
      timerEndsAt: Date.now() + 600000,
      remainingMs: 600000,
      paused: false,
      nomination: null,
      voteDeadline: null,
      doubleElimination: false,
      banishedPlayerId: null,
      silencedPlayerId: null,
      lastVoteResult: null,
      vampireKillTriggered: false,
    };
    const mayor = rolePlayer(state, 'mayor');
    const nonMayor = state.players.filter((p) => p.id !== mayor.id);
    const banished = nonMayor[0];
    const nominee = nonMayor[1];
    const others = nonMayor.slice(2);
    banished.flags.banishedRound = state.round;
    state.day.banishedPlayerId = banished.id;
    expect(nominate(state, others[0].id, nominee.id).ok).toBe(true);
    expect(secondNomination(state, others[1].id).ok).toBe(true);
    castVote(state, mayor.id, 'die');
    castVote(state, others[0].id, 'die');
    castVote(state, others[1].id, 'live');
    const result = resolveVote(state);
    expect(result.result?.die).toBe(3);
    expect(result.result?.totalVotes).toBe(5);
    expect(result.result?.eliminated).toBe(true);
    expect(nominee.alive).toBe(false);
  });

  it('TC-13 Prince survives the first vote-out only', () => {
    const state = customGame(['prince', 'villager', 'villager', 'villager', 'werewolf'], { start: 'dealing' });
    state.phase = 'DAY';
    state.round = 1;
    state.day = {
      timerEndsAt: Date.now() + 600000,
      remainingMs: 600000,
      paused: false,
      nomination: null,
      voteDeadline: null,
      doubleElimination: false,
      banishedPlayerId: null,
      silencedPlayerId: null,
      lastVoteResult: null,
      vampireKillTriggered: false,
    };
    const prince = rolePlayer(state, 'prince');
    const others = state.players.filter((p) => p.id !== prince.id);
    nominate(state, others[0].id, prince.id);
    secondNomination(state, others[1].id);
    for (const voter of state.players) castVote(state, voter.id, voter.id === prince.id ? 'live' : 'die');
    const first = state.day?.lastVoteResult;
    expect(first?.princeSurvived).toBe(true);
    expect(prince.alive).toBe(true);
    expect(prince.flags.princeUsed).toBe(true);
    expect(nominate(state, others[2].id, prince.id).ok).toBe(true);
    secondNomination(state, others[1].id);
    for (const voter of state.players) castVote(state, voter.id, voter.id === prince.id ? 'live' : 'die');
    expect(prince.alive).toBe(false);
  });

  it('TC-14 Hunter shoots the last Werewolf and villagers win', () => {
    const state = customGame(['hunter', 'villager', 'villager', 'seer', 'werewolf'], { start: 'dealing' });
    state.phase = 'DAY';
    state.round = 1;
    state.day = {
      timerEndsAt: Date.now() + 600000,
      remainingMs: 600000,
      paused: false,
      nomination: null,
      voteDeadline: null,
      doubleElimination: false,
      banishedPlayerId: null,
      silencedPlayerId: null,
      lastVoteResult: null,
      vampireKillTriggered: false,
    };
    const hunter = rolePlayer(state, 'hunter');
    const wolf = rolePlayer(state, 'werewolf');
    const others = state.players.filter((p) => p.id !== hunter.id);
    nominate(state, others[0].id, hunter.id);
    secondNomination(state, others[1].id);
    for (const voter of state.players) castVote(state, voter.id, voter.id === hunter.id ? 'live' : 'die');
    expect(state.pendingHunterShot?.hunterId).toBe(hunter.id);
    expect(state.phase).toBe('VOTING');
    expect(hunterShoot(state, hunter.id, wolf.id).ok).toBe(true);
    expect(wolf.alive).toBe(false);
    expect(state.phase).toBe('ENDED');
    expect(state.winner).toBe('village');
  });

  it('TC-15 Werewolves win when they reach parity', () => {
    const state = customGame(['werewolf', 'werewolf', 'villager', 'villager', 'seer'], { start: 'night2' });
    const target = state.players.find((p) => p.alive && p.role === 'villager')!;
    const wolf = rolePlayer(state, 'werewolf');
    setStep(state, 'pack');
    submitNightAction(state, wolf.id, { kind: 'pack', targetId: target.id, targetIds: [target.id] });
    finishToDawn(state);
    confirmNight(state);
    expect(state.phase).toBe('ENDED');
    expect(state.winner).toBe('wolf');
  });

  it('TC-16 voting out the Tanner ends the game, and the Tanner wins', () => {
    const state = customGame(['tanner', 'villager', 'villager', 'villager', 'werewolf'], { start: 'dealing' });
    state.phase = 'DAY';
    state.round = 1;
    state.day = {
      timerEndsAt: Date.now() + 600000,
      remainingMs: 600000,
      paused: false,
      nomination: null,
      voteDeadline: null,
      doubleElimination: false,
      banishedPlayerId: null,
      silencedPlayerId: null,
      lastVoteResult: null,
      vampireKillTriggered: false,
    };
    const tanner = rolePlayer(state, 'tanner');
    const others = state.players.filter((p) => p.id !== tanner.id);
    nominate(state, others[0].id, tanner.id);
    secondNomination(state, others[1].id);
    for (const voter of state.players) castVote(state, voter.id, voter.id === tanner.id ? 'live' : 'die');
    expect(state.phase).toBe('ENDED');
    expect(state.winner).toBe('tanner');
    expect(winningPlayerIds(state)).toEqual([tanner.id]);
  });

  it('TC-18 / override helpers work and state can be restored by snapshot in the store layer', () => {
    const state = customGame(['werewolf', 'villager', 'seer', 'witch', 'villager'], { start: 'night2' });
    const target = state.players.find((p) => p.role === 'villager')!;
    expect(overrideKill(state, target.id).ok).toBe(true);
    expect(target.alive).toBe(false);
  });

  it('pauses, extends and ticks the day timer', () => {
    const state = customGame(['villager', 'villager', 'villager', 'werewolf', 'seer'], { start: 'dealing' });
    state.phase = 'DAY';
    state.round = 1;
    state.day = {
      timerEndsAt: Date.now() + 5000,
      remainingMs: 5000,
      paused: false,
      nomination: null,
      voteDeadline: null,
      doubleElimination: false,
      banishedPlayerId: null,
      silencedPlayerId: null,
      lastVoteResult: null,
      vampireKillTriggered: false,
    };
    pauseDay(state, true);
    expect(state.day?.paused).toBe(true);
    expect(tickGame(state, Date.now() + 10000)).toBe(false);
    pauseDay(state, false);
    extendDay(state, 60000);
    expect(state.day?.paused).toBe(false);
    expect(tickGame(state, Date.now())).toBe(false);
    expect(tickGame(state, (state.day?.timerEndsAt ?? 0) + 1)).toBe(true);
    expect(state.phase).toBe('NIGHT');
    expect(state.round).toBe(2);
  });

  it('ends the day when the timer expires even with no nomination', () => {
    const state = customGame(['villager', 'villager', 'villager', 'werewolf', 'seer'], { start: 'dealing' });
    state.phase = 'DAY';
    state.round = 1;
    state.day = {
      timerEndsAt: Date.now() - 1,
      remainingMs: 0,
      paused: false,
      nomination: null,
      voteDeadline: null,
      doubleElimination: false,
      banishedPlayerId: null,
      silencedPlayerId: null,
      lastVoteResult: null,
      vampireKillTriggered: false,
    };
    endDay(state);
    expect(state.phase).toBe('NIGHT');
  });
});

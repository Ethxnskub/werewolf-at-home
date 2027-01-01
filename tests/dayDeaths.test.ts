import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  castVote,
  confirmNight,
  hunterShoot,
  judgeTeenageWerewolf,
  nominate,
  overrideKill,
  secondNomination,
  startDay,
  submitNightAction,
} from '../server/game/engine';
import { canSpeakToday } from '../server/game/helpers';
import type { GameState } from '../server/game/types';
import type { RoomRecord } from '../server/store';
import { buildModeratorView, buildPlayerView } from '../server/views';
import { buildSpectatorView } from '../server/views/spectator';
import { DeathCard } from '../src/components/DeathReveal';
import { customGame, finishToDawn, resolveAndConfirm, rolePlayer, setStep } from './testUtils';

const room = { id: 'room-test', code: '482913', status: 'PLAYING' } as RoomRecord;
const playerView = (state: GameState, id: string) => buildPlayerView(room, state, id, [])!;

function choose(state: GameState, role: string, targetId: string) {
  setStep(state, role === 'werewolf' ? 'pack' : role);
  return submitNightAction(state, rolePlayer(state, role).id, { kind: role, targetId, targetIds: [targetId] } as never);
}

/** A day with everyone alive, after a night in which nothing happened. */
function dayWith(roles: string[], revealOnDeath = true): GameState {
  const state = customGame(roles, { start: 'night2', revealOnDeath });
  finishToDawn(state);
  confirmNight(state);
  expect(state.phase).toBe('DAY');
  return state;
}

function voteOut(state: GameState, nomineeId: string): void {
  const [a, b] = state.players.filter((player) => player.alive && player.id !== nomineeId);
  nominate(state, a!.id, nomineeId);
  secondNomination(state, b!.id);
  for (const player of state.players.filter((entry) => entry.alive)) castVote(state, player.id, 'die');
}

describe('choosing yourself at night', () => {
  const roles = ['werewolf', 'bodyguard', 'spellcaster', 'old_hag', 'priest', 'seer', 'villager', 'villager'];

  it('is open to the roles that protect, silence or send someone away, and to no one else', () => {
    const state = customGame(roles, { start: 'night2' });
    for (const role of ['bodyguard', 'spellcaster', 'old_hag', 'priest']) {
      const self = rolePlayer(state, role);
      setStep(state, role);
      expect(playerView(state, self.id).nightPrompt?.legalTargets.map((target) => target.id)).toContain(self.id);
      expect(choose(state, role, self.id)).toEqual({ ok: true });
    }
    expect(choose(state, 'seer', rolePlayer(state, 'seer').id).ok).toBe(false);
  });

  it('keeps a Bodyguard alive, but not two nights in a row', () => {
    const state = customGame(roles, { start: 'night2' });
    const guard = rolePlayer(state, 'bodyguard');
    choose(state, 'bodyguard', guard.id);
    choose(state, 'werewolf', guard.id);
    resolveAndConfirm(state);
    expect(guard.alive).toBe(true);
    voteOut(state, rolePlayer(state, 'villager').id);
    expect(state.phase).toBe('NIGHT');
    expect(choose(state, 'bodyguard', guard.id).ok).toBe(false);
  });

  it('silences a Spellcaster who chose themself', () => {
    const state = customGame(roles, { start: 'night2' });
    const caster = rolePlayer(state, 'spellcaster');
    choose(state, 'spellcaster', caster.id);
    resolveAndConfirm(state);
    expect(canSpeakToday(state, caster)).toBe(false);
  });
});

describe('a death in daylight', () => {
  const roles = ['werewolf', 'hunter', 'seer', 'villager', 'villager', 'villager', 'villager'];

  it('tells everyone whom the Hunter shot, and their role', () => {
    const state = dayWith(roles);
    const hunter = rolePlayer(state, 'hunter');
    const seer = rolePlayer(state, 'seer');
    voteOut(state, hunter.id);
    // The Hunter voted too, and is out while the vote is still on screen.
    const { live, die, totalVotes } = state.day!.lastVoteResult!;
    expect(live + die).toBe(totalVotes);
    expect(playerView(state, seer.id).day?.nomination).toMatchObject({ eligibleCount: totalVotes });
    expect(buildSpectatorView(room, state, [], 'pending').day?.nomination).toMatchObject({ live, die, eligibleCount: totalVotes });
    expect(buildModeratorView(room, state, [], [], false).day?.nomination?.tally).toEqual({ live, die, total: totalVotes });
    // Everyone is told whom they are waiting for, and the clock waits with them.
    expect(playerView(state, seer.id).pendingHunterShot).toMatchObject({ hunterName: hunter.name, canShoot: false });
    expect(playerView(state, hunter.id).pendingHunterShot).toMatchObject({ canShoot: true });
    expect(buildSpectatorView(room, state, [], 'pending').pendingHunterShot).toEqual({ hunterName: hunter.name });
    expect(playerView(state, seer.id).day).toMatchObject({ paused: true, timerEndsAt: null });
    expect(hunterShoot(state, hunter.id, seer.id).ok).toBe(true);
    const everyone = [
      ...state.players.map((player) => playerView(state, player.id).dayDeaths),
      buildSpectatorView(room, state, [], 'pending').dayDeaths,
      buildModeratorView(room, state, [], [], false).dayDeaths,
    ];
    for (const deaths of everyone) {
      expect(deaths).toMatchObject([{ cause: 'hunter', byName: hunter.name, player: { id: seer.id, roleKey: 'seer' }, alsoDied: [] }]);
    }
  });

  it('follows a room that keeps roles secret', () => {
    const state = dayWith(roles, false);
    const hunter = rolePlayer(state, 'hunter');
    voteOut(state, hunter.id);
    expect(playerView(state, rolePlayer(state, 'seer').id).pendingHunterShot).toMatchObject({ hunterName: null });
    hunterShoot(state, hunter.id, rolePlayer(state, 'seer').id);
    const [living] = state.players.filter((player) => player.alive);
    const [death] = playerView(state, living!.id).dayDeaths;
    expect(death!.player.name).toBe(rolePlayer(state, 'seer').name);
    expect(death!.player.roleKey).toBeUndefined();
    expect(death!.byName).toBeNull();
    expect(buildModeratorView(room, state, [], [], false).dayDeaths[0]!.player.roleKey).toBe('seer');
  });

  it('covers the moderator, the Teenage Werewolf and the Vampires', () => {
    const state = dayWith([...roles, 'teenage_werewolf', 'vampire']);
    const [first, second, third] = state.players.filter((player) => player.role === 'villager');
    overrideKill(state, first!.id);
    judgeTeenageWerewolf(state, rolePlayer(state, 'teenage_werewolf').id, false);
    state.pendingVampireKill = { targetId: second!.id, round: state.round };
    nominate(state, rolePlayer(state, 'seer').id, third!.id);
    secondNomination(state, rolePlayer(state, 'hunter').id);
    expect(playerView(state, third!.id).dayDeaths.map((death) => death.player.roleKey)).toEqual(['villager', 'teenage_werewolf', 'villager']);
  });

  it('is old news after the following night, and leaves deaths at night to the dawn', () => {
    const state = dayWith(roles);
    const victim = rolePlayer(state, 'villager');
    overrideKill(state, victim.id);
    const seer = rolePlayer(state, 'seer').id;
    state.phase = 'NIGHT';
    state.round += 1;
    expect(playerView(state, seer).dayDeaths).toHaveLength(1);
    startDay(state);
    expect(playerView(state, seer).dayDeaths).toHaveLength(0);

    const night = customGame(roles, { start: 'night2' });
    choose(night, 'werewolf', rolePlayer(night, 'villager').id);
    resolveAndConfirm(night);
    expect(playerView(night, rolePlayer(night, 'seer').id).dayDeaths).toHaveLength(0);
  });

  it('reads as a sentence, for others and for the one who died', () => {
    const death = { id: 'd', at: 1, round: 2, cause: 'hunter' as const, byName: 'Bram', alsoDied: [], player: { id: 'a', name: 'Ada', seatNo: 1, roleKey: 'seer', roleNameEn: 'Seer', roleNameTh: 'ผู้หยั่งรู้' } };
    const card = (lang: 'en' | 'th', youId?: string) => renderToStaticMarkup(createElement(DeathCard, { death, lang, youId, revealed: true }));
    expect(card('en')).toContain('was shot by the Hunter, Bram');
    expect(card('en', 'a')).toContain('You were shot by the Hunter, Bram');
    expect(card('th')).toContain('ถูกนายพราน (Bram) ยิง');
    expect(card('en')).not.toContain('to banish');
  });
});

describe('players who are out', () => {
  const rolesSeen = (state: GameState, id: string) =>
    playerView(state, id)
      .players.filter((player) => player.alive)
      .map((player) => player.roleKey);

  it('see everyone’s role, even in a room that keeps roles secret, while the living do not', () => {
    const state = dayWith(['werewolf', 'seer', 'witch', 'villager', 'villager', 'villager'], false);
    const victim = rolePlayer(state, 'villager');
    expect(rolesSeen(state, victim.id).every((role) => role === undefined)).toBe(true);
    voteOut(state, victim.id);
    expect(rolesSeen(state, victim.id)).toEqual(['werewolf', 'seer', 'witch', 'villager', 'villager']);
    expect(rolesSeen(state, rolePlayer(state, 'seer').id).every((role) => role === undefined)).toBe(true);
  });

  it('wait for it while a Hunter may still shoot', () => {
    const state = dayWith(['werewolf', 'hunter', 'seer', 'villager', 'villager', 'villager', 'villager']);
    const hunter = rolePlayer(state, 'hunter');
    voteOut(state, hunter.id);
    expect(rolesSeen(state, hunter.id).every((role) => role === undefined)).toBe(true);
    hunterShoot(state, hunter.id, null);
    expect(rolesSeen(state, hunter.id)).toContain('werewolf');
  });

  it('never see them as the Ghost, who writes to the living', () => {
    const state = dayWith(['werewolf', 'ghost', 'seer', 'villager', 'villager', 'villager']);
    const ghost = rolePlayer(state, 'ghost');
    ghost.alive = false;
    expect(rolesSeen(state, ghost.id).every((role) => role === undefined)).toBe(true);
  });
});

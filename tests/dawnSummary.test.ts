import { describe, expect, it } from 'vitest';
import { submitNightAction } from '../server/game/engine';
import type { GameState } from '../server/game/types';
import type { PlayerRecord, RoomRecord } from '../server/store';
import { buildModeratorView, buildPlayerView } from '../server/views';
import { customGame, finishToDawn, rolePlayer, setStep } from './testUtils';

function recordsFor(state: GameState): PlayerRecord[] {
  return state.players.map((player) => ({
    id: player.id,
    roomId: state.roomId,
    name: player.name,
    seatNo: player.seatNo,
    tokenHash: 'hash',
    connected: true,
    voiceMuted: false, nudgedAt: 0, awaySince: 0, page: 'open' as const,
    avatar: null,
    language: 'en',
    createdAt: 0,
    lastSeenAt: 0,
    accountId: null,
    username: null,
  }));
}

function dawnGame(revealOnDeath = true) {
  const state = customGame(
    ['werewolf', 'bodyguard', 'seer', 'spellcaster', 'old_hag', 'villager', 'villager', 'villager'],
    { start: 'night2', revealOnDeath },
  );
  const wolf = rolePlayer(state, 'werewolf');
  const guard = rolePlayer(state, 'bodyguard');
  const seer = rolePlayer(state, 'seer');
  const caster = rolePlayer(state, 'spellcaster');
  const hag = rolePlayer(state, 'old_hag');
  const villagers = state.players.filter((player) => player.role === 'villager');
  const victim = villagers[0];
  const silenced = villagers[1];
  const sentAway = villagers[2];

  setStep(state, 'pack');
  expect(submitNightAction(state, wolf.id, { kind: 'pack', targetId: victim.id, targetIds: [victim.id] }).ok).toBe(true);
  setStep(state, 'bodyguard');
  expect(submitNightAction(state, guard.id, { kind: 'bodyguard', targetId: seer.id }).ok).toBe(true);
  setStep(state, 'seer');
  expect(submitNightAction(state, seer.id, { kind: 'seer', targetId: wolf.id }).ok).toBe(true);
  setStep(state, 'spellcaster');
  expect(submitNightAction(state, caster.id, { kind: 'spellcaster', targetId: silenced.id }).ok).toBe(true);
  setStep(state, 'old_hag');
  expect(submitNightAction(state, hag.id, { kind: 'old_hag', targetId: sentAway.id }).ok).toBe(true);
  finishToDawn(state);
  expect(state.phase).toBe('DAWN_REVIEW');
  return { state, wolf, guard, seer, victim, silenced, sentAway };
}

function room(): RoomRecord {
  return { id: 'room-test', code: '482913', status: 'live', revealOnDeath: true, amuletOn: false, auto: false,
 voiceOn: false,
 voiceApplied: '',
    timers: { day: 600, nomination: 45, vote: 60, turn: 60, away: 180 }, createdAt: 0, expiresAt: 0 };
}

describe('dawn summary', () => {
  it('reveals deaths and spell effects to players and moderator, but not seer targets or protection', () => {
    const { state, wolf, seer, victim, silenced, sentAway } = dawnGame();
    const records = recordsFor(state);
    const observer = state.players.find((player) => player.role === 'villager')!;

    const playerView = buildPlayerView(room(), state, observer.id, records);
    const moderatorView = buildModeratorView(room(), state, records, [], false);

    for (const dawn of [playerView?.dawn, moderatorView.dawn]) {
      expect(dawn?.deaths.map((entry) => entry.id)).toEqual([victim.id]);
      expect(dawn?.deaths[0]?.roleNameEn).toBe('Villager');
      expect(dawn?.silenced.map((entry) => entry.id)).toEqual([silenced.id]);
      expect(dawn?.sentAway.map((entry) => entry.id)).toEqual([sentAway.id]);
      const serialized = JSON.stringify(dawn);
      expect(serialized).not.toContain(wolf.name);
      expect(serialized).not.toContain(seer.name);
    }

    expect(moderatorView.night?.resolved?.saved).toEqual([]);
    expect(moderatorView.night?.resolved?.attacks).toEqual([]);
    expect(moderatorView.night?.steps.every((step) => (step.actions ?? []).length === 0)).toBe(true);
  });

  it('omits death roles when revealOnDeath is off', () => {
    const { state, victim } = dawnGame(false);
    const records = recordsFor(state);
    const playerView = buildPlayerView(room(), state, victim.id, records);
    expect(playerView?.dawn?.deaths.map((entry) => entry.id)).toEqual([victim.id]);
    expect(playerView?.dawn?.deaths[0]?.roleNameEn).toBeUndefined();
  });

  it('returns no dawn summary outside dawn', () => {
    const { state } = dawnGame();
    state.phase = 'NIGHT';
    const records = recordsFor(state);
    const playerView = buildPlayerView(room(), state, state.players[0].id, records);
    expect(playerView?.dawn).toBeNull();
  });
});

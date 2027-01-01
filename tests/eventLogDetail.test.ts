import { describe, expect, it } from 'vitest';
import {
  advanceNightStep,
  castVote,
  hunterShoot,
  nominate,
  secondNomination,
  submitNightAction,
} from '../server/game/engine';
import type { GameState } from '../server/game/types';
import { buildModeratorView, buildPlayerView, buildSpectatorView } from '../server/views';
import type { RoomRecord } from '../server/store/common';
import { logEntryText } from '../src/gameLog';
import { ROLE_DEFINITIONS } from '../shared/roles';
import { customGame, resolveAndConfirm, rolePlayer, setStep } from './testUtils';

function lines(state: GameState, lang: 'en' | 'th' = 'en'): string[] {
  const nameOf = (id: string) => state.players.find((player) => player.id === id)?.name ?? id;
  return state.log.map((entry) => logEntryText(entry, nameOf, lang));
}

function act(state: GameState, role: string, action: Record<string, unknown>): void {
  const actor = rolePlayer(state, role);
  setStep(state, role === 'werewolf' ? 'pack' : role);
  expect(submitNightAction(state, actor.id, { kind: role, ...action })).toEqual({ ok: true });
}

function voteOut(state: GameState, nomineeId: string): void {
  const [a, b] = state.players.filter((player) => player.alive && player.id !== nomineeId);
  expect(nominate(state, a!.id, nomineeId).ok).toBe(true);
  expect(secondNomination(state, b!.id).ok).toBe(true);
  for (const player of state.players.filter((entry) => entry.alive)) castVote(state, player.id, 'die');
}

const room = { id: 'room-test', code: '482913', status: 'PLAYING' } as RoomRecord;

describe('event log detail', () => {
  it('says who did what to whom during the night', () => {
    const state = customGame(['werewolf', 'bodyguard', 'seer', 'spellcaster', 'old_hag', 'villager'], { start: 'night2' });
    act(state, 'bodyguard', { targetId: 'p3' });
    act(state, 'werewolf', { targetId: 'p6' });
    act(state, 'seer', { targetId: 'p1' });
    act(state, 'spellcaster', { targetId: 'p2' });
    act(state, 'old_hag', { targetId: 'p3' });
    resolveAndConfirm(state);
    expect(lines(state)).toEqual(
      expect.arrayContaining([
        'Bodyguard protects: Player 2 → Player 3',
        'Werewolf attacks: Player 1 → Player 6',
        'Seer checks: Player 3 → Player 1 · Werewolf',
        'Spellcaster silences: Player 4 → Player 2',
        'Old Hag sends away: Player 5 → Player 3',
        'Player died: Player 6 · Villager · killed by Werewolves (Player 1)',
      ]),
    );
    expect(lines(state, 'th')).toContain('จอมเวทปิดปาก: Player 4 → Player 2');
  });

  it('records stopped attacks and roles that did not act', () => {
    const state = customGame(['werewolf', 'bodyguard', 'seer', 'villager', 'villager'], { start: 'night2' });
    act(state, 'bodyguard', { targetId: 'p4' });
    act(state, 'werewolf', { targetId: 'p4' });
    setStep(state, 'seer');
    advanceNightStep(state);
    resolveAndConfirm(state);
    expect(lines(state)).toContain('Attack stopped: Werewolves (Player 1) → Player 4 · saved by the Bodyguard');
    expect(lines(state)).toContain('Role did not act: Seer · Player 3');
  });

  it('explains day deaths, heartbreak and the Hunter', () => {
    const state = customGame(['werewolf', 'hunter', 'villager', 'villager', 'villager', 'villager', 'villager'], { start: 'night2' });
    resolveAndConfirm(state);
    state.lovers = ['p2', 'p3'];
    voteOut(state, 'p2');
    expect(hunterShoot(state, 'p2', 'p4').ok).toBe(true);
    expect(lines(state)).toEqual(
      expect.arrayContaining([
        'Vote cast: Player 1 · die',
        'Player died: Player 2 · Hunter · voted out',
        'Player died: Player 3 · Villager · died of a broken heart (Player 2)',
        'Player died: Player 4 · Villager · shot by the Hunter (Player 2)',
      ]),
    );
  });

  it('still reads logs from games started before this detail existed', () => {
    const entry = { id: 'x', at: 1, type: 'night.action', detail: { actorId: 'Bullet', kind: 'seer', choice: null } };
    expect(logEntryText(entry, (id) => id, 'en')).toBe('Night action recorded: Bullet');
    const death = { id: 'y', at: 1, type: 'player.died', detail: { name: 'Bullet', role: 'bodyguard', source: 'night' } };
    expect(logEntryText(death, (id) => id, 'en')).toBe('Player died: Bullet · Bodyguard');
  });

  it('has a sentence for every role that acts at night', () => {
    const kinds = ['pack', ...ROLE_DEFINITIONS.map((def) => def.key)];
    const acting = new Set([
      'pack', 'vampire', 'bodyguard', 'priest', 'huntress', 'revealer', 'seer', 'mystic_seer', 'aura_seer', 'sorcerer',
      'pi', 'mentalist', 'spellcaster', 'old_hag', 'cult_leader', 'cupid', 'doppelganger', 'hoodlum',
    ]);
    for (const kind of kinds.filter((key) => acting.has(key))) {
      const detail = { actorId: 'A', kind, choice: null, targetIds: ['B'] };
      expect(logEntryText({ id: kind, at: 1, type: 'night.action', detail }, (id) => id, 'en')).toMatch(/: A → B$/);
    }
  });
});

describe('vote-out announcement', () => {
  function votedOut(revealOnDeath: boolean): GameState {
    const state = customGame(['werewolf', 'bodyguard', 'villager', 'villager', 'villager', 'villager'], {
      start: 'night2',
      revealOnDeath,
    });
    resolveAndConfirm(state);
    voteOut(state, 'p2');
    expect(state.phase).toBe('NIGHT');
    return state;
  }

  it('tells everyone who left, with the role when the room reveals roles', () => {
    const state = votedOut(true);
    const expected = { player: { name: 'Player 2', roleKey: 'bodyguard' }, die: 6, live: 0, alsoDied: [] };
    expect(buildPlayerView(room, state, 'p3', [])?.voteOut).toMatchObject(expected);
    expect(buildSpectatorView(room, state, [], 'pending').voteOut).toMatchObject(expected);
  });

  it('keeps the role secret from players when the room does not', () => {
    const state = votedOut(false);
    const view = buildPlayerView(room, state, 'p3', [])?.voteOut;
    expect(view?.player).toEqual({ id: 'p2', name: 'Player 2', seatNo: 2 });
    expect(buildSpectatorView(room, state, [], 'pending').voteOut?.player.roleKey).toBeUndefined();
    expect(buildSpectatorView(room, state, [], 'approved').voteOut?.player.roleKey).toBe('bodyguard');
    expect(buildModeratorView(room, state, [], [], false).voteOut?.player.roleKey).toBe('bodyguard');
  });

  it('shows every role to approved spectators only', () => {
    const state = customGame(['werewolf', 'bodyguard', 'villager', 'villager', 'villager'], { start: 'night2' });
    for (const access of ['pending', 'denied'] as const) {
      const view = buildSpectatorView(room, state, [], access);
      expect(JSON.stringify(view)).not.toContain('roleKey');
      expect(JSON.stringify(view.players)).not.toMatch(/odyguard|erewolf/);
    }
    expect(buildSpectatorView(room, state, [], 'approved').players.map((player) => player.roleKey)).toEqual([
      'werewolf', 'bodyguard', 'villager', 'villager', 'villager',
    ]);
    expect(buildPlayerView(room, state, 'p3', [])?.players.some((player) => player.roleKey)).toBe(false);
  });

  it('is gone once the next night is over', () => {
    const state = votedOut(true);
    resolveAndConfirm(state);
    expect(state.phase).toBe('DAY');
    expect(buildPlayerView(room, state, 'p3', [])?.voteOut).toBeNull();
  });
});

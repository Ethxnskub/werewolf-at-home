import { describe, expect, it } from 'vitest';
import type { GameState } from '../server/game/types';
import { voiceSilence, voiceView } from '../server/voice';
import type { RoomRecord } from '../server/store/common';
import { customGame } from './testUtils';

const silence = (state: GameState | undefined, id: string, voiceMuted = false) =>
  voiceSilence('player', state, { id, voiceMuted });

describe('who may talk in voice chat', () => {
  function game(phase: GameState['phase']): GameState {
    const state = customGame(['werewolf', 'seer', 'villager', 'villager', 'villager'], { start: 'night2' });
    state.phase = phase;
    state.players[2]!.alive = false;
    state.players[3]!.flags.silencedRound = state.round;
    state.players[4]!.flags.banishedRound = state.round;
    return state;
  }

  it('lets everyone talk in the lobby and after the game', () => {
    for (const state of [undefined, game('ENDED')]) {
      expect(silence(state, 'p3')).toBeNull();
      expect(voiceSilence('spectator', state)).toBeNull();
    }
  });

  it('follows the rules of the day', () => {
    for (const phase of ['DAY', 'VOTING'] as const) {
      const state = game(phase);
      expect(['p1', 'p2', 'p3', 'p4', 'p5'].map((id) => silence(state, id))).toEqual([null, null, 'dead', 'silenced', 'away']);
      expect(voiceSilence('spectator', state)).toBe('spectator');
    }
  });

  it('leaves only the moderator talking at night', () => {
    for (const phase of ['NIGHT', 'DAWN_REVIEW'] as const) {
      const state = game(phase);
      expect(silence(state, 'p1')).toBe('night');
      expect(silence(state, 'p2')).toBe('night');
      expect(voiceSilence('moderator', state)).toBeNull();
    }
  });

  it('respects a mute by the moderator in every phase', () => {
    for (const state of [undefined, game('DAY'), game('ENDED')]) expect(silence(state, 'p1', true)).toBe('muted');
  });

  it('is hidden on servers without a voice service', () => {
    const auth = { roomId: 'r', code: '1', role: 'moderator' as const };
    expect(voiceView(auth, { voiceOn: true } as RoomRecord, undefined, [])).toBeNull();
  });
});

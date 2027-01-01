import { describe, expect, it } from 'vitest';
import { nominate, secondNomination, tickGame, voteToEndDay } from '../server/game/engine';
import type { GameState } from '../server/game/types';
import { buildPlayerView } from '../server/views';
import type { RoomRecord } from '../server/store/common';
import { customGame, resolveAndConfirm } from './testUtils';

function day(players = 6): GameState {
  const state = customGame(['werewolf', ...Array.from({ length: players - 1 }, () => 'villager')], { start: 'night2' });
  resolveAndConfirm(state);
  expect(state.phase).toBe('DAY');
  return state;
}

const vote = (state: GameState, ...ids: string[]) => ids.map((id) => voteToEndDay(state, id, true).ok);
const dayOf = (state: GameState, id: string) => buildPlayerView({ id: 'r', code: '1' } as RoomRecord, state, id, [])?.day;
const endVote = (state: GameState, id: string) => dayOf(state, id)?.endVote;

describe('voting to end the day early', () => {
  it('needs more than half of the living players', () => {
    const state = day(6);
    vote(state, 'p1', 'p2', 'p3');
    expect(state.phase).toBe('DAY');
    expect(endVote(state, 'p1')).toEqual({ votes: 3, needed: 4, mine: true, open: true });
    vote(state, 'p4');
    expect(state.phase).toBe('NIGHT');
    expect(state.round).toBe(3);
    expect(state.log.find((entry) => entry.type === 'day.votedToEnd')?.detail).toEqual({ votes: 4, needed: 4 });
  });

  it('counts each player once and lets them take it back', () => {
    const state = day(6);
    vote(state, 'p1', 'p1', 'p1', 'p1', 'p1');
    expect(endVote(state, 'p1')?.votes).toBe(1);
    voteToEndDay(state, 'p1', false);
    expect(endVote(state, 'p1')).toMatchObject({ votes: 0, mine: false });
  });

  it('is open to silenced players, but not to dead or sent-away ones', () => {
    const state = day(6);
    state.players[1]!.flags.silencedRound = state.round;
    state.players[2]!.flags.banishedRound = state.round;
    state.players[3]!.alive = false;
    expect(vote(state, 'p2', 'p3', 'p4')).toEqual([true, false, false]);
    expect(endVote(state, 'p2')).toEqual({ votes: 1, needed: 3, mine: true, open: true });
    expect(endVote(state, 'p4')).toMatchObject({ mine: false, open: false });
  });

  it('waits for an open nomination and keeps the votes', () => {
    const state = day(6);
    vote(state, 'p1', 'p2', 'p3');
    nominate(state, 'p1', 'p2');
    expect(vote(state, 'p4')).toEqual([false]);
    expect(endVote(state, 'p5')).toMatchObject({ votes: 3, open: false });
    state.day!.nomination = null;
    vote(state, 'p4');
    expect(state.phase).toBe('NIGHT');
  });

  it('passes when a player who had not voted dies', () => {
    const state = day(6);
    vote(state, 'p1', 'p2', 'p3');
    expect(tickGame(state)).toBe(false);
    state.players[5]!.alive = false;
    expect(tickGame(state)).toBe(true);
    expect(state.phase).toBe('NIGHT');
  });

  it('starts from zero on the next day, and works in games dealt before this existed', () => {
    const state = day(6);
    vote(state, 'p1', 'p2', 'p3', 'p4');
    resolveAndConfirm(state);
    expect(endVote(state, 'p1')?.votes).toBe(0);
    delete state.day!.endVotes;
    expect(vote(state, 'p1')).toEqual([true]);
  });

  it('lets undo return to the day with one vote missing', () => {
    const state = day(5);
    const before: number[] = [];
    vote(state, 'p1', 'p2');
    voteToEndDay(state, 'p3', true, () => before.push(state.day!.endVotes!.length));
    expect(before).toEqual([2]);
    expect(state.phase).toBe('NIGHT');
  });
});

describe('seconding a nomination', () => {
  it('takes a raised hand and no voice, so a silenced player may do it', () => {
    const state = day(6);
    state.players[1]!.flags.silencedRound = state.round;
    expect(nominate(state, 'p2', 'p5')).toMatchObject({ ok: false });
    expect(nominate(state, 'p1', 'p5').ok).toBe(true);
    expect(dayOf(state, 'p2')?.canSecond).toBe(true);
    expect(secondNomination(state, 'p2').ok).toBe(true);
    expect(state.day!.nomination).toMatchObject({ seconderId: 'p2', status: 'voting' });
    expect(state.phase).toBe('VOTING');
  });

  it('is not for those who are away or out, nor for the two it is about', () => {
    const state = day(6);
    state.players[1]!.flags.banishedRound = state.round;
    state.players[2]!.alive = false;
    nominate(state, 'p1', 'p5');
    for (const id of ['p1', 'p2', 'p3', 'p5']) {
      expect(Boolean(dayOf(state, id)?.canSecond), id).toBe(false);
      expect(secondNomination(state, id).ok, id).toBe(false);
    }
    expect(dayOf(state, 'p4')?.canSecond).toBe(true);
  });
});


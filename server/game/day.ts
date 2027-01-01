import { randomUUID } from 'node:crypto';
import { timerMs } from '../../shared/timers.js';
import type { GamePlayer, GameState, VoteResult } from './types.js';
import {
  addLog,
  announceDayDeath,
  canSpeakToday,
  canVoteToday,
  isBanished,
  playerById,
} from './helpers.js';
import {
  applyDeaths,
  beginNight,
  checkWinAndEnd,
  makeDayState,
} from './engine.js';

export function eligibleVoters(state: GameState): GamePlayer[] {
  return state.players.filter((player) => canVoteToday(state, player));
}

export function voteWeight(player: GamePlayer): number {
  return player.role === 'mayor' ? 2 : 1;
}

export function nominate(state: GameState, actorId: string, nomineeId: string): { ok: boolean; error?: string } {
  if (state.phase !== 'DAY' || !state.day) return { ok: false, error: 'Nominations only happen during the day.' };
  if (state.day.nomination) return { ok: false, error: 'A nomination is already open.' };
  const actor = playerById(state, actorId);
  const nominee = playerById(state, nomineeId);
  if (!actor || !nominee) return { ok: false, error: 'Unknown player.' };
  if (!canSpeakToday(state, actor)) return { ok: false, error: 'You cannot nominate right now.' };
  if (!nominee.alive) return { ok: false, error: 'That player is already out.' };
  if (isBanished(state, nominee)) return { ok: false, error: 'That player is away today.' };
  if (actor.id === nominee.id) return { ok: false, error: 'You cannot nominate yourself.' };
  state.day.nomination = {
    id: randomUUID(),
    nomineeId,
    nominatorId: actorId,
    seconderId: null,
    status: 'nominated',
    votes: {},
    voteWeights: {},
    result: null,
  };
  state.day.nominationDeadline = Date.now() + timerMs(state.settings, 'nomination');
  addLog(state, 'nomination.make', { actorId, nomineeId });
  return { ok: true };
}

function resetDayForSecondElimination(state: GameState): void {
  if (!state.day) return;
  state.phase = 'DAY';
  state.day.doubleElimination = false;
  state.day.nomination = null;
  state.day.nominationDeadline = null;
  state.day.voteDeadline = null;
  state.day.timerEndsAt = Date.now() + timerMs(state.settings, 'day');
  state.day.remainingMs = timerMs(state.settings, 'day');
  state.day.paused = false;
  state.day.endVotes = [];
  addLog(state, 'day.second', { round: state.round });
}

export function afterElimination(state: GameState): void {
  if (state.pendingHunterShot) return;
  if (checkWinAndEnd(state)) return;
  if (state.day?.doubleElimination) {
    resetDayForSecondElimination(state);
    return;
  }
  beginNight(state, state.round + 1);
}

export function secondNomination(state: GameState, actorId: string): { ok: boolean; error?: string } {
  if (state.phase !== 'DAY' || !state.day?.nomination) return { ok: false, error: 'There is no nomination to second.' };
  const nomination = state.day.nomination;
  if (nomination.status !== 'nominated') return { ok: false, error: 'This nomination is no longer open.' };
  const actor = playerById(state, actorId);
  if (!actor) return { ok: false, error: 'Unknown player.' };
  if (!canSpeakToday(state, actor)) return { ok: false, error: 'You cannot second right now.' };
  if (actor.id === nomination.nominatorId) return { ok: false, error: 'The nominator cannot second their own nomination.' };
  if (actor.id === nomination.nomineeId) return { ok: false, error: 'The nominee cannot second their own nomination.' };

  nomination.seconderId = actorId;
  nomination.status = 'voting';
  state.day.nominationDeadline = null;
  state.day.voteDeadline = Date.now() + timerMs(state.settings, 'vote');
  addLog(state, 'nomination.second', { actorId, nomineeId: nomination.nomineeId });

  if (state.pendingVampireKill && !state.day.vampireKillTriggered) {
    state.day.vampireKillTriggered = true;
    const target = playerById(state, state.pendingVampireKill.targetId);
    const byIds = state.pendingVampireKill.byIds;
    state.pendingVampireKill = null;
    if (target?.alive) {
      announceDayDeath(state, applyDeaths(state, [target.id], { source: 'vampire', byDay: false, byIds }).deaths);
      addLog(state, 'vampire.kill', { targetId: target.id });
      if (checkWinAndEnd(state)) return { ok: true };
      if (!state.pendingHunterShot) {
        const nominee = playerById(state, nomination.nomineeId);
        if (!nominee?.alive) {
          nomination.status = 'failed';
          nomination.result = {
            nomineeId: nomination.nomineeId,
            live: 0,
            die: 0,
            totalVotes: 0,
            eliminated: false,
            skipReason: 'nominee_died',
          };
          state.day.nomination = null;
          state.day.voteDeadline = null;
          state.phase = 'DAY';
          addLog(state, 'vote.failed', { reason: 'nominee_died' });
          return { ok: true };
        }
      }
    }
  }
  state.phase = 'VOTING';
  return { ok: true };
}

export function castVote(state: GameState, voterId: string, choice: 'live' | 'die'): { ok: boolean; error?: string; resolved?: boolean } {
  if (state.phase !== 'VOTING' || !state.day?.nomination || state.day.nomination.status !== 'voting') {
    return { ok: false, error: 'Voting is not open.' };
  }
  const nomination = state.day.nomination;
  const voter = playerById(state, voterId);
  if (!voter) return { ok: false, error: 'Unknown player.' };
  if (!canVoteToday(state, voter)) return { ok: false, error: 'You cannot vote right now.' };
  if (voter.role === 'pacifist' && choice === 'die') return { ok: false, error: 'The Pacifist may only vote live.' };
  if (voter.role === 'idiot' && choice === 'live') return { ok: false, error: 'The Village Idiot may only vote die.' };
  nomination.votes[voterId] = choice;
  nomination.voteWeights[voterId] = voteWeight(voter);
  addLog(state, 'vote.cast', { voterId, choice });
  const eligible = eligibleVoters(state);
  const allVoted = eligible.every((player) => nomination.votes[player.id]);
  if (allVoted) {
    resolveVote(state);
    return { ok: true, resolved: true };
  }
  return { ok: true };
}

function recordVoteOut(
  state: GameState,
  playerId: string,
  deaths: string[],
  result: VoteResult,
  savedId: string | null = null,
): void {
  state.lastVoteOut = {
    id: randomUUID(),
    at: Date.now(),
    round: state.round,
    playerId,
    savedId,
    alsoDied: deaths.filter((id) => id !== playerId),
    live: result.live,
    die: result.die,
  };
}

export function resolveVote(
  state: GameState,
  options: { martyrSacrifice?: boolean } = {},
): { ok: boolean; error?: string; result?: VoteResult } {
  if (state.phase !== 'VOTING' || !state.day?.nomination) return { ok: false, error: 'Voting is not open.' };
  const nomination = state.day.nomination;
  if (nomination.status !== 'voting') return { ok: false, error: 'This vote is already closed.' };
  const eligible = eligibleVoters(state);
  const totalWeight = eligible.reduce((sum, player) => sum + voteWeight(player), 0);
  const dieWeight = eligible.reduce((sum, player) => {
    const vote = nomination.votes[player.id];
    return vote === 'die' ? sum + voteWeight(player) : sum;
  }, 0);
  const liveWeight = totalWeight - dieWeight;
  const majority = dieWeight > totalWeight / 2;
  const result: VoteResult = {
    nomineeId: nomination.nomineeId,
    live: liveWeight,
    die: dieWeight,
    totalVotes: totalWeight,
    eliminated: false,
  };
  nomination.result = result;
  state.day.lastVoteResult = result;
  state.day.voteDeadline = null;
  addLog(state, 'vote.result', { nominationId: nomination.id, live: liveWeight, die: dieWeight, total: totalWeight });

  if (!majority) {
    nomination.status = 'failed';
    result.skipReason = 'half_or_less';
    state.phase = 'DAY';
    state.day.nomination = null;
    if (state.day.timerEndsAt === null) state.day.timerEndsAt = Date.now() + state.day.remainingMs;
    addLog(state, 'vote.failed', { nomineeId: nomination.nomineeId, reason: 'not_majority' });
    return { ok: true, result };
  }

  const nominee = playerById(state, nomination.nomineeId);
  if (!nominee?.alive) {
    nomination.status = 'failed';
    result.skipReason = 'already_dead';
    state.phase = 'DAY';
    state.day.nomination = null;
    return { ok: true, result };
  }

  if (nominee.role === 'prince' && !nominee.flags.princeUsed) {
    nominee.flags.princeUsed = true;
    nomination.status = 'failed';
    result.princeSurvived = true;
    state.phase = 'DAY';
    state.day.nomination = null;
    if (state.day.timerEndsAt === null) state.day.timerEndsAt = Date.now() + state.day.remainingMs;
    addLog(state, 'prince.survive', { playerId: nominee.id });
    return { ok: true, result };
  }

  if (options.martyrSacrifice) {
    const martyr = state.players.find((player) => player.alive && player.role === 'martyr' && !player.flags.martyrUsed);
    if (!martyr) return { ok: false, error: 'No living Martyr can take this death.' };
    martyr.flags.martyrUsed = true;
    result.martyrSaved = true;
    nomination.status = 'passed';
    const sacrifice = applyDeaths(state, [martyr.id], { source: 'martyr', byDay: true });
    recordVoteOut(state, martyr.id, sacrifice.deaths, result, nominee.id);
    addLog(state, 'martyr.saved', { martyrId: martyr.id, savedId: nominee.id });
    afterElimination(state);
    return { ok: true, result };
  }

  result.eliminated = true;
  nomination.status = 'eliminated';
  const outcome = applyDeaths(state, [nominee.id], { source: 'vote', byDay: true });
  recordVoteOut(state, nominee.id, outcome.deaths, result);
  addLog(state, 'vote.eliminated', { playerId: nominee.id, deaths: outcome.deaths });
  if (outcome.pendingHunter) {
    state.phase = 'VOTING';
    return { ok: true, result };
  }
  afterElimination(state);
  return { ok: true, result };
}

export function endDay(state: GameState): void {
  if (state.phase !== 'DAY' && state.phase !== 'VOTING') return;
  if (state.phase === 'VOTING' && state.day?.nomination?.status === 'voting') {
    resolveVote(state);
    if ((state.phase as string) !== 'DAY') return;
  }
  if (!state.day) return;
  if (state.pendingVampireKill && !state.day.vampireKillTriggered) {
    state.day.vampireKillTriggered = true;
    const target = playerById(state, state.pendingVampireKill.targetId);
    const byIds = state.pendingVampireKill.byIds;
    state.pendingVampireKill = null;
    if (target?.alive) {
      const outcome = applyDeaths(state, [target.id], { source: 'vampire', byDay: false, byIds });
      announceDayDeath(state, outcome.deaths);
      addLog(state, 'vampire.kill', { targetId: target.id });
      if (outcome.pendingHunter) {
        state.phase = 'DAWN_REVIEW';
        if (state.pendingHunterShot) state.pendingHunterShot.source = 'night';
        state.day = makeDayState(false, state);
        if (state.day) state.day.paused = true;
        return;
      }
    }
  }
  if (checkWinAndEnd(state)) return;
  beginNight(state, state.round + 1);
}

/** Counts only players who may still vote today; more than half of them ends the day. */
export function endDayTally(
  state: GameState,
  votes: string[] = state.day?.endVotes ?? [],
): { voterIds: string[]; needed: number } {
  const eligible = eligibleVoters(state).map((player) => player.id);
  return { voterIds: eligible.filter((id) => votes.includes(id)), needed: Math.floor(eligible.length / 2) + 1 };
}

function dayEndPasses(state: GameState, votes?: string[]): boolean {
  if (state.phase !== 'DAY' || !state.day || state.day.nomination) return false;
  const { voterIds, needed } = endDayTally(state, votes);
  return voterIds.length >= needed;
}

function endDayByVote(state: GameState): void {
  const { voterIds, needed } = endDayTally(state);
  addLog(state, 'day.votedToEnd', { votes: voterIds.length, needed });
  endDay(state);
}

/** One vote per player, which they can take back. `beforeEnd` runs while the deciding vote is not cast yet. */
export function voteToEndDay(
  state: GameState,
  playerId: string,
  end: boolean,
  beforeEnd: () => void = () => undefined,
): { ok: boolean; error?: string } {
  if (state.phase !== 'DAY' || !state.day) return { ok: false, error: 'The day is not open.' };
  if (state.day.nomination) return { ok: false, error: 'Finish the nomination first.' };
  const player = playerById(state, playerId);
  if (!player || !canVoteToday(state, player)) return { ok: false, error: 'You cannot vote right now.' };
  const others = (state.day.endVotes ?? []).filter((id) => id !== playerId);
  const votes = end ? [...others, playerId] : others;
  if (votes.length === (state.day.endVotes ?? []).length) return { ok: true };
  const passes = end && dayEndPasses(state, votes);
  if (passes) beforeEnd();
  state.day.endVotes = votes;
  addLog(state, end ? 'day.endVote' : 'day.endVote.withdrawn', { playerId });
  if (passes) endDayByVote(state);
  return { ok: true };
}

export function pauseDay(state: GameState, paused: boolean): void {
  if (!state.day) return;
  if (paused && !state.day.paused) {
    state.day.remainingMs = Math.max(0, (state.day.timerEndsAt ?? Date.now()) - Date.now());
    state.day.timerEndsAt = null;
    state.day.paused = true;
  } else if (!paused && state.day.paused) {
    state.day.timerEndsAt = Date.now() + state.day.remainingMs;
    state.day.paused = false;
  }
}

export function extendDay(state: GameState, additionalMs: number): void {
  if (!state.day) return;
  state.day.remainingMs += additionalMs;
  if (!state.day.paused && state.day.timerEndsAt !== null) state.day.timerEndsAt += additionalMs;
  if (state.phase === 'VOTING' && state.day.voteDeadline !== null) state.day.voteDeadline += additionalMs;
  addLog(state, 'day.extend', { additionalMs });
}

export function tickGame(state: GameState, now = Date.now()): boolean {
  if (
    state.phase === 'DAY' &&
    state.day &&
    !state.day.paused &&
    state.day.nomination?.status === 'nominated' &&
    typeof state.day.nominationDeadline === 'number' &&
    state.day.nominationDeadline <= now
  ) {
    const nomination = state.day.nomination;
    nomination.status = 'failed';
    nomination.result = {
      nomineeId: nomination.nomineeId,
      live: 0,
      die: 0,
      totalVotes: 0,
      eliminated: false,
      skipReason: 'not_seconded',
    };
    state.day.lastVoteResult = nomination.result;
    state.day.nomination = null;
    state.day.nominationDeadline = null;
    state.day.voteDeadline = null;
    addLog(state, 'nomination.expired', { nomineeId: nomination.nomineeId });
    return true;
  }
  if (state.phase === 'VOTING' && state.day && state.day.voteDeadline !== null && state.day.voteDeadline <= now) {
    resolveVote(state);
    return true;
  }
  // Someone who had not voted left the village, so the votes already cast are now enough.
  if (dayEndPasses(state)) {
    endDayByVote(state);
    return true;
  }
  if (state.phase === 'DAY' && state.day && !state.day.paused && state.day.timerEndsAt !== null && state.day.timerEndsAt <= now) {
    if (state.day.nomination?.status === 'nominated') {
      state.day.nomination.status = 'failed';
      state.day.nomination.result = {
        nomineeId: state.day.nomination.nomineeId,
        live: 0,
        die: 0,
        totalVotes: 0,
        eliminated: false,
        skipReason: 'day_ended',
      };
      state.day.lastVoteResult = state.day.nomination.result;
      state.day.nomination = null;
      state.day.nominationDeadline = null;
      state.day.voteDeadline = null;
    }
    endDay(state);
    return true;
  }
  return false;
}

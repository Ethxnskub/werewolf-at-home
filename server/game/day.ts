import { randomUUID } from 'node:crypto';
import { NOMINATE_AGAIN_MS } from '../../shared/constants.js';
import { timerMs } from '../../shared/timers.js';
import type { DayState, GamePlayer, GameState, VoteResult } from './types.js';
import { announceDayDeath, applyDeaths, type DeathOutcome } from './deaths.js';
import { addLog, canSpeakToday, canVoteToday, isBanished, playerById, voteWeight } from './helpers.js';
import { DONE, refuse, type Outcome } from './outcome.js';
import { beginNight, checkWinAndEnd, endGame } from './phases.js';
import { tannerWin } from './win.js';

const WAIT_FOR_SHOT = 'Wait for the Hunter’s shot first.';

function eligibleVoters(state: GameState): GamePlayer[] {
  return state.players.filter((player) => canVoteToday(state, player));
}

export function nominate(state: GameState, actorId: string, nomineeId: string): Outcome {
  if (state.phase !== 'DAY' || !state.day) return refuse('Nominations only happen during the day.');
  if (state.pendingHunterShot) return refuse(WAIT_FOR_SHOT);
  if (state.day.nomination) return refuse('A nomination is already open.');
  const actor = playerById(state, actorId);
  const nominee = playerById(state, nomineeId);
  if (!actor || !nominee) return refuse('Unknown player.');
  if (!canSpeakToday(state, actor)) return refuse('You cannot nominate right now.');
  if (!nominee.alive) return refuse('That player is already out.');
  if (isBanished(state, nominee)) return refuse('That player is away today.');
  if (actor.id === nominee.id) return refuse('You cannot nominate yourself.');
  if (nominateAfter(state.day, actor.id, Date.now()) !== null) return refuse('Wait a few seconds before you nominate again.');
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
  return DONE;
}

/** The nomination is over, and whoever made it lets the others go first for a moment. */
function closeNomination(day: DayState): void {
  if (!day.nomination) return;
  day.nominateAfter = { ...day.nominateAfter, [day.nomination.nominatorId]: Date.now() + NOMINATE_AGAIN_MS };
  day.nomination = null;
}

/** When this player may nominate again, or null if that is now. */
export function nominateAfter(day: DayState, playerId: string, now: number): number | null {
  const until = day.nominateAfter?.[playerId] ?? 0;
  return until > now ? until : null;
}

function resetDayForSecondElimination(state: GameState): void {
  if (!state.day) return;
  state.phase = 'DAY';
  state.day.doubleElimination = false;
  closeNomination(state.day);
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

/** Whoever the Vampires marked dies once a day: at the first seconded nomination, or else when it ends. */
function killVampireVictim(state: GameState): DeathOutcome | null {
  const { day, pendingVampireKill: marked } = state;
  if (!day || !marked || day.vampireKillTriggered) return null;
  day.vampireKillTriggered = true;
  state.pendingVampireKill = null;
  if (!playerById(state, marked.targetId)?.alive) return null;
  const outcome = applyDeaths(state, [marked.targetId], { source: 'vampire', byIds: marked.byIds });
  announceDayDeath(state, outcome.deaths);
  addLog(state, 'vampire.kill', { targetId: marked.targetId });
  return outcome;
}

/** Ends a nomination that never came to a vote. */
function dropNomination(state: GameState, skipReason: string): VoteResult | null {
  const nomination = state.day?.nomination;
  if (!state.day || !nomination) return null;
  const { nomineeId } = nomination;
  closeNomination(state.day);
  state.day.nominationDeadline = null;
  state.day.voteDeadline = null;
  return { nomineeId, live: 0, die: 0, totalVotes: 0, eliminated: false, skipReason };
}

export function secondNomination(state: GameState, actorId: string): Outcome {
  if (state.phase !== 'DAY' || !state.day?.nomination) return refuse('There is no nomination to second.');
  if (state.pendingHunterShot) return refuse(WAIT_FOR_SHOT);
  const nomination = state.day.nomination;
  if (nomination.status !== 'nominated') return refuse('This nomination is no longer open.');
  const actor = playerById(state, actorId);
  if (!actor) return refuse('Unknown player.');
  // It takes a raised hand and no voice, so whoever is silenced may second as well.
  if (!canVoteToday(state, actor)) return refuse('You cannot second right now.');
  if (actor.id === nomination.nominatorId) return refuse('The nominator cannot second their own nomination.');
  if (actor.id === nomination.nomineeId) return refuse('The nominee cannot second their own nomination.');

  nomination.seconderId = actorId;
  nomination.status = 'voting';
  state.day.nominationDeadline = null;
  state.day.voteDeadline = Date.now() + timerMs(state.settings, 'vote');
  addLog(state, 'nomination.second', { actorId, nomineeId: nomination.nomineeId });

  state.phase = 'VOTING';
  if (killVampireVictim(state) && !state.pendingHunterShot && !checkWinAndEnd(state)) settleVote(state);
  return DONE;
}

/** Closes a vote that can no longer go on: the nominee is gone, or nobody is left who has not voted. */
export function settleVote(state: GameState): void {
  const { day, phase } = state;
  if (!day || (phase !== 'DAY' && phase !== 'VOTING')) return;
  const { nomination } = day;
  const fallsAway = nomination
    ? !playerById(state, nomination.nomineeId)?.alive || (phase === 'DAY' && !playerById(state, nomination.nominatorId))
    : phase === 'VOTING';
  if (fallsAway) {
    dropNomination(state, 'nominee_died');
    state.phase = 'DAY';
    addLog(state, 'vote.failed', { nomineeId: nomination?.nomineeId ?? null, reason: 'nominee_died' });
  } else if (phase === 'VOTING' && nomination?.status === 'voting' && hasEveryoneVoted(state)) {
    resolveVote(state);
  }
}

function hasEveryoneVoted(state: GameState): boolean {
  return eligibleVoters(state).every((player) => state.day?.nomination?.votes[player.id]);
}

/**
 * The Martyr offers to die in the nominee's place, or takes the offer back. Only
 * they see it, so the village does not learn that a Martyr is among them.
 */
export function offerSacrifice(state: GameState, playerId: string, offered: boolean): Outcome {
  const nomination = state.phase === 'VOTING' ? state.day?.nomination : null;
  if (nomination?.status !== 'voting') return refuse('Voting is not open.');
  if (state.pendingHunterShot) return refuse(WAIT_FOR_SHOT);
  if (!canSacrifice(state, playerById(state, playerId))) return refuse('You cannot take this death.');
  nomination.martyrId = offered ? playerId : null;
  return DONE;
}

export function canSacrifice(state: GameState, player: GamePlayer | undefined): player is GamePlayer {
  const nomineeId = state.day?.nomination?.nomineeId;
  return player?.role === 'martyr' && !player.flags.martyrUsed && canVoteToday(state, player) && player.id !== nomineeId;
}

export function castVote(state: GameState, voterId: string, choice: 'live' | 'die'): { ok: boolean; error?: string; resolved?: boolean } {
  if (state.phase !== 'VOTING' || !state.day?.nomination || state.day.nomination.status !== 'voting') {
    return refuse('Voting is not open.');
  }
  if (state.pendingHunterShot) return refuse(WAIT_FOR_SHOT);
  const nomination = state.day.nomination;
  const voter = playerById(state, voterId);
  if (!voter) return refuse('Unknown player.');
  if (!canVoteToday(state, voter)) return refuse('You cannot vote right now.');
  if (voter.role === 'pacifist' && choice === 'die') return refuse('The Pacifist may only vote live.');
  if (voter.role === 'idiot' && choice === 'live') return refuse('The Village Idiot may only vote die.');
  nomination.votes[voterId] = choice;
  nomination.voteWeights[voterId] = voteWeight(voter);
  addLog(state, 'vote.cast', { voterId, choice });
  if (hasEveryoneVoted(state)) {
    resolveVote(state);
    return { ok: true, resolved: true };
  }
  return DONE;
}

function recordVoteOut(
  state: GameState,
  playerId: string,
  deaths: string[],
  result: VoteResult,
  savedId: string | null = null,
): void {
  state.sceneAt = Date.now();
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
): Outcome & { result?: VoteResult } {
  if (state.phase !== 'VOTING' || !state.day?.nomination) return refuse('Voting is not open.');
  const nomination = state.day.nomination;
  if (nomination.status !== 'voting') return refuse('This vote is already closed.');
  if (state.pendingHunterShot) return refuse(WAIT_FOR_SHOT);
  const weigh = (voters: GamePlayer[]) => voters.reduce((sum, player) => sum + voteWeight(player), 0);
  const voters = eligibleVoters(state);
  const total = weigh(voters);
  const die = weigh(voters.filter((player) => nomination.votes[player.id] === 'die'));
  const live = total - die;
  const result: VoteResult = { nomineeId: nomination.nomineeId, live, die, totalVotes: total, eliminated: false };
  nomination.result = result;
  state.day.lastVoteResult = result;
  state.day.voteDeadline = null;
  addLog(state, 'vote.result', { nominationId: nomination.id, live, die, total });

  const backToDay = (day: DayState, { resumeTimer }: { resumeTimer: boolean }) => {
    state.phase = 'DAY';
    closeNomination(day);
    if (resumeTimer) day.timerEndsAt ??= Date.now() + day.remainingMs;
  };
  if (die <= total / 2) {
    result.skipReason = 'half_or_less';
    backToDay(state.day, { resumeTimer: true });
    addLog(state, 'vote.failed', { nomineeId: nomination.nomineeId, reason: 'not_majority' });
    return { ok: true, result };
  }

  const nominee = playerById(state, nomination.nomineeId);
  if (!nominee?.alive) {
    result.skipReason = 'already_dead';
    backToDay(state.day, { resumeTimer: false });
    return { ok: true, result };
  }

  if (nominee.role === 'prince' && !nominee.flags.princeUsed) {
    nominee.flags.princeUsed = true;
    result.princeSurvived = true;
    backToDay(state.day, { resumeTimer: true });
    addLog(state, 'prince.survive', { playerId: nominee.id });
    return { ok: true, result };
  }

  const offered = playerById(state, nomination.martyrId);
  const martyr = options.martyrSacrifice ? state.players.find((player) => canSacrifice(state, player)) : offered;
  if (options.martyrSacrifice && !martyr) return refuse('No living Martyr can take this death.');
  if (canSacrifice(state, martyr)) {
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
  if (nominee.role === 'tanner') endGame(state, tannerWin(state));
  else afterElimination(state);
  return { ok: true, result };
}

export function endDay(state: GameState): Outcome {
  if (state.phase !== 'DAY' && state.phase !== 'VOTING') return refuse('Day is not active.');
  if (state.pendingHunterShot) return refuse(WAIT_FOR_SHOT);
  if (state.phase === 'VOTING' && state.day?.nomination?.status === 'voting') {
    resolveVote(state);
    if ((state.phase as string) !== 'DAY') return DONE;
  }
  dropNomination(state, 'day_ended');
  state.phase = 'DAY';
  killVampireVictim(state);
  // The night waits for the Hunter's shot.
  if (state.pendingHunterShot) (state.pendingHunterShot as NonNullable<GameState['pendingHunterShot']>).endsDay = true;
  else if (!checkWinAndEnd(state)) beginNight(state, state.round + 1);
  return DONE;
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
  if (state.phase !== 'DAY' || !state.day || state.day.nomination || state.pendingHunterShot) return false;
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
): Outcome {
  if (state.phase !== 'DAY' || !state.day) return refuse('The day is not open.');
  if (state.pendingHunterShot) return refuse(WAIT_FOR_SHOT);
  if (state.day.nomination) return refuse('Finish the nomination first.');
  const player = playerById(state, playerId);
  if (!player || !canVoteToday(state, player)) return refuse('You cannot vote right now.');
  const others = (state.day.endVotes ?? []).filter((id) => id !== playerId);
  const votes = end ? [...others, playerId] : others;
  if (votes.length === (state.day.endVotes ?? []).length) return DONE;
  const passes = end && dayEndPasses(state, votes);
  if (passes) beforeEnd();
  state.day.endVotes = votes;
  addLog(state, end ? 'day.endVote' : 'day.endVote.withdrawn', { playerId });
  if (passes) endDayByVote(state);
  return DONE;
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

/** Moves the game on when one of its timers has run out. Returns whether anything changed. */
export function tickGame(state: GameState, now = Date.now()): boolean {
  const { day, phase } = state;
  // The clocks stand still until a Hunter has fired.
  if (!day || state.pendingHunterShot) return false;
  if (phase === 'VOTING' && !day.nomination) {
    settleVote(state);
    return true;
  }
  const ranOut = (deadline: number | null | undefined) => typeof deadline === 'number' && deadline <= now;
  const nominated = phase === 'DAY' && !day.paused && day.nomination?.status === 'nominated';
  if (nominated && ranOut(day.nominationDeadline)) {
    const nomineeId = day.nomination?.nomineeId;
    day.lastVoteResult = dropNomination(state, 'not_seconded');
    addLog(state, 'nomination.expired', { nomineeId });
    return true;
  }
  if (phase === 'VOTING' && ranOut(day.voteDeadline)) {
    resolveVote(state);
    return true;
  }
  // Someone who had not voted left the village, so the votes already cast are now enough.
  if (dayEndPasses(state)) {
    endDayByVote(state);
    return true;
  }
  if (phase === 'DAY' && !day.paused && ranOut(day.timerEndsAt)) {
    if (nominated) day.lastVoteResult = dropNomination(state, 'day_ended');
    endDay(state);
    return true;
  }
  return false;
}

import { currentStep, isTurnOver, playerById } from './helpers.js';
import { afterElimination, settleVote } from './day.js';
import { beginNight, checkWinAndEnd, startDay } from './phases.js';
import type { GameState } from './types.js';

/**
 * Puts right what no longer fits after someone died, left or came back in the
 * middle of a phase. Without this a vote could wait for a nominee who is gone.
 * Only a vote that is open waits for a Hunter's shot before it is put right.
 */
export function settle(state: GameState): void {
  const step = state.phase === 'NIGHT' ? currentStep(state.night) : null;
  if (step?.status === 'waiting' && !step.noteOnly && isTurnOver(state, step)) step.status = 'done';
  if (!state.pendingHunterShot || state.phase !== 'VOTING') settleVote(state);
}

/** Ends the game if that decided it, but not before a Hunter's shot, and otherwise goes on with the phase it happened in. */
export function checkWinOrSettle(state: GameState): void {
  if (state.pendingHunterShot || !checkWinAndEnd(state)) settle(state);
}

/** Everything waits for a Hunter's shot. This picks the game up where it stopped. */
export function goOnAfterShot(state: GameState, shot: NonNullable<GameState['pendingHunterShot']>): void {
  const { day, night, phase } = state;
  if (day) {
    const waited = Date.now() - (shot.at ?? Date.now());
    if (day.timerEndsAt !== null) day.timerEndsAt += waited;
    if (day.voteDeadline !== null) day.voteDeadline += waited;
    if (day.nominationDeadline) day.nominationDeadline += waited;
  }
  if (checkWinAndEnd(state)) return;
  if (phase === 'DAWN_REVIEW' && night?.confirmed) startDay(state);
  else if (phase === 'VOTING' && day?.nomination && day.nomination.status !== 'voting') afterElimination(state);
  else if (phase === 'DAY' && shot.endsDay) beginNight(state, state.round + 1);
  else settle(state);
}

/** Stops waiting for a shot by a Hunter who left, or who is alive again. */
export function dropShotOf(state: GameState, playerId: string): void {
  const shot = state.pendingHunterShot;
  const hunter = playerById(state, playerId);
  if (shot?.hunterId !== playerId || (hunter && !hunter.alive && !hunter.left)) return;
  state.pendingHunterShot = null;
  goOnAfterShot(state, shot);
}

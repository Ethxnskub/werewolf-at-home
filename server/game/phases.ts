import { timerMs } from '../../shared/timers.js';
import { addLog, playerById } from './helpers.js';
import { buildNightState } from './night/steps.js';
import type { DayState, GameState } from './types.js';
import { evaluateWin, type Win } from './win.js';

/** `ready` means the player has seen their role card. Late players still count during the first night. */
export function canMarkReady(state: GameState): boolean {
  return state.phase === 'DEALING' || (state.phase === 'NIGHT' && state.round === 1);
}

export function markPlayerReady(state: GameState, playerId: string): void {
  const player = playerById(state, playerId);
  if (!player || !canMarkReady(state)) return;
  player.ready = true;
  beginNightIfAllReady(state);
}

export function beginNightIfAllReady(state: GameState): void {
  if (state.phase === 'DEALING' && state.players.every((player) => player.ready)) beginNight(state, 1);
}

export function beginNight(state: GameState, round: number): void {
  state.round = round;
  state.phase = 'NIGHT';
  state.sceneAt = Date.now();
  state.day = null;
  state.night = buildNightState(state);
  addLog(state, 'night.begin', { round });
}

export function makeDayState(state: GameState, doubleElimination: boolean): DayState {
  const alive = state.players.filter((player) => player.alive);
  return {
    timerEndsAt: Date.now() + timerMs(state.settings, 'day'),
    remainingMs: timerMs(state.settings, 'day'),
    paused: false,
    nomination: null,
    nominationDeadline: null,
    voteDeadline: null,
    doubleElimination,
    banishedPlayerId: alive.find((player) => player.flags.banishedRound === state.round)?.id ?? null,
    silencedPlayerId: alive.find((player) => player.flags.silencedRound === state.round)?.id ?? null,
    lastVoteResult: null,
    vampireKillTriggered: false,
  };
}

export function startDay(state: GameState, doubleElimination = state.day?.doubleElimination ?? false): void {
  state.phase = 'DAY';
  state.sceneAt = Date.now();
  state.pendingHunterShot = null;
  state.day = makeDayState(state, doubleElimination);
  addLog(state, 'day.begin', { round: state.round, doubleElimination });
}

export function endGame(state: GameState, { winner, winners, reasonEn, reasonTh }: Win): void {
  state.phase = 'ENDED';
  state.sceneAt = Date.now();
  state.winner = winner;
  state.winners = winners;
  state.endedReason = reasonEn;
  state.endedReasonTh = reasonTh;
  state.day = null;
  state.pendingHunterShot = null;
  addLog(state, 'game.ended', { winner, winners, reason: reasonEn });
}

/** Ends the game if someone has won. Whether it is over now, also when it already was. */
export function checkWinAndEnd(state: GameState): boolean {
  if (state.phase === 'ENDED') return true;
  const win = evaluateWin(state);
  if (win) endGame(state, win);
  return Boolean(win);
}

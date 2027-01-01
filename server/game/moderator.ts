import { roleDefinition } from '../../shared/roles.js';
import type { GameState } from './types.js';
import { afterElimination } from './day.js';
import { announceDayDeath, applyDeaths } from './deaths.js';
import { addLog, playerById } from './helpers.js';
import { DONE, refuse, type Outcome } from './outcome.js';
import { beginNightIfAllReady, checkWinAndEnd, endGame, startDay } from './phases.js';

export function hunterShoot(state: GameState, hunterId: string, targetId: string | null): Outcome {
  const pending = state.pendingHunterShot;
  if (!pending || pending.hunterId !== hunterId) return refuse('There is no Hunter shot waiting.');
  const hunter = playerById(state, hunterId);
  if (!hunter) return refuse('Unknown Hunter.');
  const resumePhase = state.phase;
  hunter.flags.hunterUsed = true;
  state.pendingHunterShot = null;
  if (targetId) {
    const target = playerById(state, targetId);
    if (!target?.alive) return refuse('Choose a living target.');
    const outcome = applyDeaths(state, [targetId], {
      source: 'hunter',
      byDay: resumePhase === 'VOTING',
      byIds: [hunterId],
    });
    announceDayDeath(state, outcome.deaths, 'hunter', hunterId);
    addLog(state, 'hunter.shot', { hunterId, targetId, deaths: outcome.deaths });
    if (outcome.pendingHunter) return DONE;
  } else {
    addLog(state, 'hunter.skip', { hunterId });
  }
  if (checkWinAndEnd(state)) return DONE;
  if (resumePhase === 'DAWN_REVIEW') startDay(state);
  if (resumePhase === 'VOTING') afterElimination(state);
  return DONE;
}

export function overrideKill(state: GameState, playerId: string): Outcome {
  const player = playerById(state, playerId);
  if (!player) return refuse('Unknown player.');
  if (!player.alive) return refuse('That player is already out.');
  const byDay = state.phase === 'DAY' || state.phase === 'VOTING';
  const outcome = applyDeaths(state, [playerId], { source: 'moderator', byDay });
  if (byDay) announceDayDeath(state, outcome.deaths);
  addLog(state, 'moderator.kill', { playerId, deaths: outcome.deaths });
  if (!outcome.pendingHunter) checkWinAndEnd(state);
  return DONE;
}

export function judgeTeenageWerewolf(state: GameState, playerId: string, said: boolean): Outcome {
  const player = playerById(state, playerId);
  if (!player || player.role !== 'teenage_werewolf') return refuse('That player is not the Teenage Werewolf.');
  if (!player.alive) return refuse('That player is already out.');
  if (state.phase !== 'DAY' && state.phase !== 'VOTING') return refuse('The Teenage Werewolf is judged during the day.');
  if (player.flags.teenageJudgedRound === state.round) return refuse('Already judged this round.');
  player.flags.teenageJudgedRound = state.round;
  addLog(state, 'teenage.judge', { playerId, said });
  if (!said) {
    const outcome = applyDeaths(state, [playerId], { source: 'teenage_werewolf', byDay: true });
    announceDayDeath(state, outcome.deaths);
    if (!outcome.pendingHunter) checkWinAndEnd(state);
  }
  return DONE;
}

export function overrideRevive(state: GameState, playerId: string): Outcome {
  const player = playerById(state, playerId);
  if (!player) return refuse('Unknown player.');
  if (player.alive) return refuse('That player is already alive.');
  if (state.phase === 'ENDED') return refuse('The game has ended.');
  player.alive = true;
  player.flags.diedRound = undefined;
  player.flags.diedBy = undefined;
  addLog(state, 'moderator.revive', { playerId });
  return DONE;
}

export function overrideKickPlayer(state: GameState, playerId: string): Outcome {
  const index = state.players.findIndex((player) => player.id === playerId);
  if (index < 0) return refuse('Unknown player.');
  const [removed] = state.players.splice(index, 1);
  state.players.forEach((player, seatIndex) => {
    player.seatNo = seatIndex + 1;
  });
  if (state.lovers?.includes(playerId)) state.lovers = null;
  if (state.amulet?.holderId === playerId) state.amulet = null;
  if (state.pendingVampireKill?.targetId === playerId) state.pendingVampireKill = null;
  if (state.pendingHunterShot?.hunterId === playerId) state.pendingHunterShot = null;
  if (state.day?.nomination) {
    const nom = state.day.nomination;
    if (nom.nomineeId === playerId) state.day.nomination = null;
    else if (nom.nominatorId === playerId) nom.nominatorId = '';
    if (nom.seconderId === playerId) nom.seconderId = null;
  }
  state.cultMembers = state.cultMembers.filter((id) => id !== playerId);
  addLog(state, 'moderator.kick', { playerId, name: removed.name });
  if (state.phase !== 'ENDED') checkWinAndEnd(state);
  beginNightIfAllReady(state);
  return DONE;
}

export function overrideSetRole(state: GameState, playerId: string, roleKey: string): Outcome {
  const player = playerById(state, playerId);
  if (!player) return refuse('Unknown player.');
  if (!roleDefinition(roleKey)) return refuse('Unknown role.');
  const from = player.role;
  player.role = roleKey;
  player.originalRole = roleKey;
  addLog(state, 'moderator.role', { playerId, from, to: roleKey });
  return DONE;
}

export function overrideEndGame(state: GameState, winner: string): Outcome {
  const allowed = ['village', 'wolf', 'vampire', 'cult', 'lovers', 'lone_wolf', 'tanner', 'hoodlum', 'draw'];
  if (!allowed.includes(winner)) return refuse('Unknown winner.');
  endGame(state, {
    winner,
    winners: [...new Set([...state.extraWinners, winner])],
    reasonEn: 'The moderator ended the game.',
    reasonTh: 'ผู้ดำเนินเกมจบเกม',
  });
  return DONE;
}

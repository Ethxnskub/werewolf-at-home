import { roleDefinition } from '../../shared/roles.js';
import type { GameState } from './types.js';
import { addLog, announceDayDeath, playerById } from './helpers.js';
import { afterElimination, applyDeaths, beginNightIfAllReady, checkWinAndEnd, endGame, startDay } from './engine.js';

export function hunterShoot(state: GameState, hunterId: string, targetId: string | null): { ok: boolean; error?: string } {
  const pending = state.pendingHunterShot;
  if (!pending || pending.hunterId !== hunterId) return { ok: false, error: 'There is no Hunter shot waiting.' };
  const hunter = playerById(state, hunterId);
  if (!hunter) return { ok: false, error: 'Unknown Hunter.' };
  const resumePhase = state.phase;
  hunter.flags.hunterUsed = true;
  state.pendingHunterShot = null;
  if (targetId) {
    const target = playerById(state, targetId);
    if (!target?.alive) return { ok: false, error: 'Choose a living target.' };
    const outcome = applyDeaths(state, [targetId], {
      source: 'hunter',
      byDay: resumePhase === 'VOTING',
      byIds: [hunterId],
    });
    announceDayDeath(state, outcome.deaths, 'hunter', hunterId);
    addLog(state, 'hunter.shot', { hunterId, targetId, deaths: outcome.deaths });
    if (outcome.pendingHunter) return { ok: true };
  } else {
    addLog(state, 'hunter.skip', { hunterId });
  }
  if (checkWinAndEnd(state)) return { ok: true };
  if (resumePhase === 'DAWN_REVIEW') {
    const double = state.day?.doubleElimination ?? false;
    startDay(state, double);
    return { ok: true };
  }
  if (resumePhase === 'VOTING') {
    afterElimination(state);
  }
  return { ok: true };
}

export function overrideKill(state: GameState, playerId: string): { ok: boolean; error?: string } {
  const player = playerById(state, playerId);
  if (!player) return { ok: false, error: 'Unknown player.' };
  if (!player.alive) return { ok: false, error: 'That player is already out.' };
  const byDay = state.phase === 'DAY' || state.phase === 'VOTING';
  const outcome = applyDeaths(state, [playerId], { source: 'moderator', byDay });
  if (byDay) announceDayDeath(state, outcome.deaths);
  addLog(state, 'moderator.kill', { playerId, deaths: outcome.deaths });
  if (!outcome.pendingHunter) checkWinAndEnd(state);
  return { ok: true };
}

export function judgeTeenageWerewolf(state: GameState, playerId: string, said: boolean): { ok: boolean; error?: string } {
  const player = playerById(state, playerId);
  if (!player || player.role !== 'teenage_werewolf') return { ok: false, error: 'That player is not the Teenage Werewolf.' };
  if (!player.alive) return { ok: false, error: 'That player is already out.' };
  if (state.phase !== 'DAY' && state.phase !== 'VOTING') return { ok: false, error: 'The Teenage Werewolf is judged during the day.' };
  if (player.flags.teenageJudgedRound === state.round) return { ok: false, error: 'Already judged this round.' };
  player.flags.teenageJudgedRound = state.round;
  addLog(state, 'teenage.judge', { playerId, said });
  if (!said) {
    const outcome = applyDeaths(state, [playerId], { source: 'teenage_werewolf', byDay: true });
    announceDayDeath(state, outcome.deaths);
    if (!outcome.pendingHunter) checkWinAndEnd(state);
  }
  return { ok: true };
}

export function overrideRevive(state: GameState, playerId: string): { ok: boolean; error?: string } {
  const player = playerById(state, playerId);
  if (!player) return { ok: false, error: 'Unknown player.' };
  if (player.alive) return { ok: false, error: 'That player is already alive.' };
  if (state.phase === 'ENDED') return { ok: false, error: 'The game has ended.' };
  player.alive = true;
  player.flags.diedRound = undefined;
  player.flags.diedBy = undefined;
  addLog(state, 'moderator.revive', { playerId });
  return { ok: true };
}

export function overrideKickPlayer(state: GameState, playerId: string): { ok: boolean; error?: string } {
  const index = state.players.findIndex((player) => player.id === playerId);
  if (index < 0) return { ok: false, error: 'Unknown player.' };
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
  return { ok: true };
}

export function overrideSetRole(state: GameState, playerId: string, roleKey: string): { ok: boolean; error?: string } {
  const player = playerById(state, playerId);
  if (!player) return { ok: false, error: 'Unknown player.' };
  if (!roleDefinition(roleKey)) return { ok: false, error: 'Unknown role.' };
  const from = player.role;
  player.role = roleKey;
  player.originalRole = roleKey;
  addLog(state, 'moderator.role', { playerId, from, to: roleKey });
  return { ok: true };
}

export function overrideEndGame(state: GameState, winner: string): { ok: boolean; error?: string } {
  const allowed = ['village', 'wolf', 'vampire', 'cult', 'lovers', 'lone_wolf', 'tanner', 'hoodlum', 'draw'];
  if (!allowed.includes(winner)) return { ok: false, error: 'Unknown winner.' };
  endGame(state, {
    ended: true,
    winner,
    winners: [...new Set([...state.extraWinners, winner])],
    extraWinners: [...state.extraWinners],
    reasonEn: 'The moderator ended the game.',
    reasonTh: 'ผู้ดำเนินเกมจบเกม',
  });
  return { ok: true };
}

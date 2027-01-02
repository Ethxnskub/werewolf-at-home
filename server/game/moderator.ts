import { roleDefinition } from '../../shared/roles.js';
import type { GamePlayer, GameState } from './types.js';
import { announceDayDeath, applyDeaths } from './deaths.js';
import { addLog, playerById } from './helpers.js';
import { allWinners } from './win.js';
import { DONE, refuse, type Outcome } from './outcome.js';
import { updateTurnAfterRoleChange } from './night/actions.js';
import { beginNightIfAllReady, endGame } from './phases.js';
import { checkWinOrSettle, dropShotOf, goOnAfterShot, settle } from './settle.js';

const isDaytime = ({ phase }: GameState) => phase === 'DAY' || phase === 'VOTING';

export function hunterShoot(state: GameState, hunterId: string, targetId: string | null): Outcome {
  const pending = state.pendingHunterShot;
  if (!pending || pending.hunterId !== hunterId) return refuse('There is no Hunter shot waiting.');
  const hunter = playerById(state, hunterId);
  if (!hunter) return refuse('Unknown Hunter.');
  if (targetId && !playerById(state, targetId)?.alive) return refuse('Choose a living target.');
  hunter.flags.hunterUsed = true;
  state.pendingHunterShot = null;
  if (targetId) {
    const outcome = applyDeaths(state, [targetId], { source: 'hunter', byDay: isDaytime(state), byIds: [hunterId] });
    announceDayDeath(state, outcome.deaths, 'hunter', hunterId);
    addLog(state, 'hunter.shot', { hunterId, targetId, deaths: outcome.deaths });
  } else {
    addLog(state, 'hunter.skip', { hunterId });
  }
  // The shot can hit someone who took over as Hunter, who then fires in turn.
  const next = state.pendingHunterShot as typeof pending | null;
  if (next) {
    Object.assign(next, { at: pending.at, endsDay: pending.endsDay });
    settle(state);
  } else goOnAfterShot(state, pending);
  return DONE;
}

export function overrideKill(state: GameState, playerId: string): Outcome {
  const player = playerById(state, playerId);
  if (!player) return refuse('Unknown player.');
  if (!player.alive) return refuse('That player is already out.');
  if (state.phase === 'ENDED') return refuse('The game has ended.');
  const byDay = isDaytime(state);
  const outcome = applyDeaths(state, [playerId], { source: 'moderator', byDay });
  if (byDay) announceDayDeath(state, outcome.deaths);
  addLog(state, 'moderator.kill', { playerId, deaths: outcome.deaths });
  checkWinOrSettle(state);
  return DONE;
}

export function judgeTeenageWerewolf(state: GameState, playerId: string, said: boolean): Outcome {
  const player = playerById(state, playerId);
  if (!player || player.role !== 'teenage_werewolf') return refuse('That player is not the Teenage Werewolf.');
  if (!player.alive) return refuse('That player is already out.');
  if (!isDaytime(state)) return refuse('The Teenage Werewolf is judged during the day.');
  if (player.flags.teenageJudgedRound === state.round) return refuse('Already judged this round.');
  player.flags.teenageJudgedRound = state.round;
  addLog(state, 'teenage.judge', { playerId, said });
  if (!said) {
    const outcome = applyDeaths(state, [playerId], { source: 'teenage_werewolf', byDay: true });
    announceDayDeath(state, outcome.deaths);
    checkWinOrSettle(state);
  }
  return DONE;
}

export function overrideRevive(state: GameState, playerId: string): Outcome {
  const player = playerById(state, playerId);
  if (!player) return refuse('Unknown player.');
  if (player.alive) return refuse('That player is already alive.');
  if (player.left) return refuse('That player has left.');
  if (state.phase === 'ENDED') return refuse('The game has ended.');
  player.alive = true;
  player.flags.diedRound = undefined;
  player.flags.diedBy = undefined;
  addLog(state, 'moderator.revive', { playerId });
  dropShotOf(state, playerId);
  settle(state);
  return DONE;
}

/** Whether someone said that they go, or their phone was not heard from any more. */
type Farewell = 'player.left' | 'player.lost';

/** The game goes on as if they had never had a seat. */
function removePlayer(state: GameState, player: GamePlayer, event: 'moderator.kick' | Farewell): void {
  const { id: playerId, name, username } = player;
  state.players.splice(state.players.indexOf(player), 1);
  state.players.forEach((other, seatIndex) => {
    other.seatNo = seatIndex + 1;
  });
  if (state.lovers?.includes(playerId)) state.lovers = null;
  if (state.amulet?.holderId === playerId) state.amulet = null;
  if (state.pendingVampireKill?.targetId === playerId) state.pendingVampireKill = null;
  state.cultMembers = state.cultMembers.filter((id) => id !== playerId);
  addLog(state, event, { playerId, name, username });
  if (state.phase !== 'ENDED') {
    dropShotOf(state, playerId);
    checkWinOrSettle(state);
  }
  beginNightIfAllReady(state);
}

export function overrideKickPlayer(state: GameState, playerId: string): Outcome {
  const player = playerById(state, playerId);
  if (!player) return refuse('Unknown player.');
  removePlayer(state, player, 'moderator.kick');
  return DONE;
}

/**
 * Someone gives up their seat. Whoever is alive is out of the game. The dead, and everyone
 * once it is over, stay in its story, or the last page would lose a player with each who goes.
 */
export function leaveGame(state: GameState, playerId: string, how: Farewell = 'player.left'): Outcome {
  const player = playerById(state, playerId);
  if (!player) return refuse('Unknown player.');
  if (player.alive && state.phase !== 'ENDED') {
    removePlayer(state, player, how);
    return DONE;
  }
  if (player.left) return DONE;
  player.left = true;
  if (state.phase === 'ENDED') return DONE;
  addLog(state, how, { playerId, name: player.name, username: player.username });
  dropShotOf(state, playerId);
  // A Ghost would have had more to write.
  settle(state);
  return DONE;
}

export function overrideSetRole(state: GameState, playerId: string, roleKey: string): Outcome {
  const player = playerById(state, playerId);
  if (!player) return refuse('Unknown player.');
  if (!roleDefinition(roleKey)) return refuse('Unknown role.');
  if (state.phase === 'ENDED') return refuse('The game has ended.');
  const from = player.role;
  player.role = roleKey;
  player.originalRole = roleKey;
  addLog(state, 'moderator.role', { playerId, from, to: roleKey });
  updateTurnAfterRoleChange(state, player);
  return DONE;
}

export function overrideEndGame(state: GameState, winner: string): Outcome {
  const allowed = ['village', 'wolf', 'vampire', 'cult', 'lovers', 'lone_wolf', 'tanner', 'hoodlum', 'draw'];
  if (!allowed.includes(winner)) return refuse('Unknown winner.');
  if (state.phase === 'ENDED') return refuse('The game has ended.');
  endGame(state, {
    winner,
    winners: allWinners(state, winner),
    reasonEn: 'The moderator ended the game.',
    reasonTh: 'ผู้ดำเนินเกมจบเกม',
  });
  return DONE;
}

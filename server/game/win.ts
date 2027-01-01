import { roleDefinition } from '../../shared/roles.js';
import { addLog, alivePlayers, isVampire, isWolf, playerById, sideOf } from './helpers.js';
import type { GamePlayer, GameState } from './types.js';

export interface Win {
  winner: string;
  /** The winner, and anyone who reached a goal of their own. */
  winners: string[];
  reasonEn: string;
  reasonTh: string;
}

/** Any death counts for a Tanner. Unless the village voted for it, the others play on. */
function noteTanner(state: GameState): void {
  const died = state.players.some((player) => !player.alive && (player.originalRole === 'tanner' || player.role === 'tanner'));
  if (!died || state.extraWinners.includes('tanner')) return;
  state.extraWinners.push('tanner');
  addLog(state, 'winner.extra', { winner: 'tanner' });
}

/** A Hoodlum wins if both their targets are out, and they are still there to see it. */
function hoodlumWins(state: GameState, { role, alive, flags: { hoodlumChoices: targets = [] } }: GamePlayer): boolean {
  return role === 'hoodlum' && alive && targets.length === 2 && targets.every((id) => !playerById(state, id)?.alive);
}

/** The winner, and everyone who reached a goal of their own. */
export function allWinners(state: GameState, winner: string): string[] {
  const along = state.extraWinners.filter((entry) => entry !== 'hoodlum');
  if (state.players.some((player) => hoodlumWins(state, player))) along.push('hoodlum');
  return [...new Set([...along, winner])].filter((entry) => entry !== 'draw');
}

/** A village that votes out the Tanner has lost right there, whoever else is left. */
export function tannerWin(state: GameState): Win {
  return {
    winner: 'tanner',
    winners: allWinners(state, 'tanner'),
    reasonEn: 'The village voted out the Tanner.',
    reasonTh: 'หมู่บ้านโหวตยาจกออก',
  };
}

/** Returns who has won, or null while the game goes on. */
export function evaluateWin(state: GameState): Win | null {
  noteTanner(state);
  const won = (winner: string, reasonEn: string, reasonTh: string): Win => ({
    winner,
    winners: allWinners(state, winner),
    reasonEn,
    reasonTh,
  });
  const alive = alivePlayers(state);
  if (alive.length === 0) return won('draw', 'No one is left alive.', 'ไม่มีผู้เล่นเหลืออยู่');

  const hasCult = state.players.some((player) => player.originalRole === 'cult_leader');
  if (hasCult && alive.every((player) => state.cultMembers.includes(player.id) || player.role === 'cult_leader')) {
    return won('cult', 'Every living player belongs to the cult.', 'ผู้เล่นที่ยังมีชีวิตทุกคนอยู่ในลัทธิ');
  }

  if (state.lovers && alive.length === 2) {
    const [a, b] = state.lovers.map((id) => playerById(state, id));
    if (a?.alive && b?.alive && sideOf(a) !== sideOf(b)) {
      return won('lovers', 'The two lovers are the last ones standing.', 'คู่รักสองคนเป็นผู้รอดชีวิตคนสุดท้าย');
    }
  }

  const wolves = alive.filter((player) => isWolf(player.role));
  const vampires = alive.filter((player) => isVampire(player.role)).length;
  if (wolves.length === 1 && wolves[0]!.role === 'lone_wolf' && alive.length <= 2) {
    return won('lone_wolf', 'The Lone Wolf is the last Werewolf standing.', 'มนุษย์หมาป่าเดียวดายเป็นมนุษย์หมาป่าคนสุดท้าย');
  }
  if (vampires > 0 && wolves.length === 0 && vampires * 2 >= alive.length) {
    return won('vampire', 'The Vampires equal or outnumber the village.', 'แวมไพร์มีจำนวนเท่ากับหรือมากกว่าชาวบ้าน');
  }
  if (wolves.length > 0 && vampires === 0 && wolves.length * 2 >= alive.length) {
    return won('wolf', 'The Werewolves equal or outnumber the village.', 'มนุษย์หมาป่ามีจำนวนเท่ากับหรือมากกว่าชาวบ้าน');
  }
  if (wolves.length === 0 && vampires === 0) {
    return won('village', 'Every Werewolf and Vampire is gone.', 'มนุษย์หมาป่าและแวมไพร์หมดไปแล้ว');
  }
  return null;
}

/** Whether a player belongs to each kind of winner. */
const WINNERS: Record<string, (player: GamePlayer, state: GameState) => boolean> = {
  // The Minion and the Sorcerer win with the pack, and the Lone Wolf only as the last wolf alive.
  wolf: (player, state) =>
    roleDefinition(player.role)?.team === 'wolf' &&
    !(player.role === 'lone_wolf' && state.players.some((other) => other.alive && isWolf(other.role) && other.id !== player.id)),
  village: ({ role }) => roleDefinition(role)?.team === 'village',
  vampire: ({ role }) => isVampire(role),
  cult: ({ id, role, originalRole }, state) =>
    state.cultMembers.includes(id) || originalRole === 'cult_leader' || role === 'cult_leader',
  lovers: ({ id }, state) => Boolean(state.lovers?.includes(id)),
  lone_wolf: ({ role }) => role === 'lone_wolf',
  // The moderator can also end a game by naming one of these.
  tanner: ({ role, originalRole, alive }, { winner }) => (role === 'tanner' || originalRole === 'tanner') && (!alive || winner === 'tanner'),
  hoodlum: (player, state) => hoodlumWins(state, player) || (state.winner === 'hoodlum' && player.role === 'hoodlum'),
};

export function winningPlayerIds(state: GameState): string[] {
  if (state.phase !== 'ENDED') return [];
  return state.players
    .filter((player) => state.winners.some((winner) => WINNERS[winner]?.(player, state)))
    .map((player) => player.id);
}

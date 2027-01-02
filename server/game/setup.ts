import { randomInt } from 'node:crypto';
import { roleDefinition } from '../../shared/roles.js';
import { dealRoles } from './deal.js';
import { addLog } from './helpers.js';
import type { GamePlayer, GameSettings, GameState } from './types.js';

interface StartGameInput {
  gameId: string;
  roomId: string;
  roomCode: string;
  players: Array<Pick<GamePlayer, 'id' | 'name' | 'seatNo' | 'connected' | 'language' | 'tokenHash' | 'accountId' | 'username'>>;
  roleCounts: Record<string, number>;
  settings: GameSettings;
  /** Games since each player's last werewolf card, by player id. Nobody has waited without it. */
  wolfWaits?: ReadonlyMap<string, number>;
}

/** Returns what is wrong with the setup, or null when the game can start. */
export function validateRoleSetup(playerCount: number, roleCounts: Record<string, number>): string | null {
  if (playerCount < 5 || playerCount > 20) return 'A game needs between 5 and 20 players.';
  let total = 0;
  for (const [roleKey, rawCount] of Object.entries(roleCounts)) {
    const count = Number(rawCount);
    if (!Number.isInteger(count) || count < 0) return 'Role counts must be whole numbers.';
    const def = roleDefinition(roleKey);
    if (!def) return `Unknown role: ${roleKey}`;
    if (count > def.maxCount) return `${def.en} can appear at most ${def.maxCount} time${def.maxCount === 1 ? '' : 's'}.`;
    total += count;
  }
  if (total !== playerCount) return `Role total (${total}) must equal the number of players (${playerCount}).`;
  return null;
}

export function createDealtGame(input: StartGameInput): GameState {
  const { players: seats, roleCounts, settings } = input;
  const error = validateRoleSetup(seats.length, roleCounts);
  if (error) throw new Error(error);
  const deck = Object.entries(roleCounts).flatMap(([roleKey, count]) => Array<string>(count).fill(roleKey));
  const cards = dealRoles(deck, seats.map(({ id }) => input.wolfWaits?.get(id) ?? 0));
  const now = Date.now();
  const players = seats.map((seat, index): GamePlayer => {
    const role = cards[index]!;
    return { ...seat, role, originalRole: role, alive: true, ready: false, flags: {} };
  });
  const state: GameState = {
    id: input.gameId,
    roomId: input.roomId,
    roomCode: input.roomCode,
    phase: 'DEALING',
    round: 1,
    players,
    roleCounts: { ...roleCounts },
    settings: { ...settings },
    night: null,
    day: null,
    lovers: null,
    cultMembers: players.filter((player) => player.role === 'cult_leader').map((player) => player.id),
    amulet: null,
    pendingVampireKill: null,
    packVictimsNextNight: 1,
    packBlockedNextNight: false,
    alphaConvertAvailable: false,
    winner: null,
    winners: [],
    endedReason: null,
    endedReasonTh: null,
    pendingHunterShot: null,
    log: [],
    createdAt: now,
    updatedAt: now,
  };
  if (settings.amuletOn) {
    const holder = players[randomInt(0, players.length)]!;
    state.amulet = { holderId: holder.id, previousHolders: [holder.id], destroyed: false, attacked: false };
  }
  addLog(state, 'game.dealt', { playerCount: players.length, roles: roleCounts });
  return state;
}

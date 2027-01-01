import { ROLE_DEFINITIONS, roleDefinition } from '../../shared/roles.js';
import type { DayDeath, GamePlayer, GameState, NightStep } from './types.js';

export const PACK_ROLES = new Set([
  'werewolf',
  'wolf_cub',
  'lone_wolf',
  'teenage_werewolf',
  'alpha_wolf',
]);

export const VAMPIRE_ROLES = new Set(['vampire']);

export function isPackMember(role: string): boolean {
  return PACK_ROLES.has(role);
}

export function isActualWolf(role: string): boolean {
  return PACK_ROLES.has(role);
}

export function isVampire(role: string): boolean {
  return VAMPIRE_ROLES.has(role);
}

export function isSeerWolfResult(player: GamePlayer): boolean {
  return isActualWolf(player.role) || player.role === 'lycan' || Boolean(player.flags.cursedConverted) || isVampire(player.role);
}

export function isAuraSpecial(player: GamePlayer): boolean {
  return !(player.role === 'villager' || isActualWolf(player.role));
}

export function mentalistTeam(player: GamePlayer): string {
  if (isActualWolf(player.role) || player.role === 'minion' || player.role === 'sorcerer' || player.flags.cursedConverted) {
    return 'wolf';
  }
  if (isVampire(player.role)) return 'vampire';
  const def = roleDefinition(player.role);
  if (!def) return player.role;
  if (def.team === 'village') return 'village';
  return player.role;
}

export function playerById(state: GameState, id: string | null | undefined): GamePlayer | undefined {
  if (!id) return undefined;
  return state.players.find((player) => player.id === id);
}

export function alivePlayers(state: GameState): GamePlayer[] {
  return state.players.filter((player) => player.alive);
}

export function aliveActualWolves(state: GameState): GamePlayer[] {
  return state.players.filter((player) => player.alive && isActualWolf(player.role));
}

export function isBanished(state: GameState, player: GamePlayer): boolean {
  return player.flags.banishedRound === state.round;
}

export function isSilenced(state: GameState, player: GamePlayer): boolean {
  return player.flags.silencedRound === state.round;
}

export function canVoteToday(state: GameState, player: GamePlayer): boolean {
  return player.alive && !isBanished(state, player);
}

/** Whoever was just voted out is not alive any more, but did vote. */
export function voterCount(state: GameState): number {
  const able = state.players.filter((player) => canVoteToday(state, player)).length;
  return Math.max(able, Object.keys(state.day?.nomination?.votes ?? {}).length);
}

export function canSpeakToday(state: GameState, player: GamePlayer): boolean {
  return player.alive && !isBanished(state, player) && !isSilenced(state, player);
}

export function seatOrder(state: GameState): GamePlayer[] {
  return [...state.players].sort((a, b) => a.seatNo - b.seatNo);
}

export function nearestLivingNeighbors(state: GameState, playerId: string): string[] {
  const ordered = seatOrder(state);
  const index = ordered.findIndex((player) => player.id === playerId);
  if (index === -1) return [];
  const found: string[] = [];
  const total = ordered.length;
  for (let step = 1; step < total; step += 1) {
    const candidate = ordered[(index - step + total) % total];
    if (candidate.id !== playerId && candidate.alive) {
      found.push(candidate.id);
      break;
    }
  }
  for (let step = 1; step < total; step += 1) {
    const candidate = ordered[(index + step) % total];
    if (candidate.id !== playerId && candidate.alive && !found.includes(candidate.id)) {
      found.push(candidate.id);
      break;
    }
  }
  return found;
}

export function livingNeighborsForPi(state: GameState, playerId: string): string[] {
  const ordered = seatOrder(state);
  const index = ordered.findIndex((player) => player.id === playerId);
  if (index === -1) return [];
  const total = ordered.length;
  const result = [playerId];
  for (const offset of [-1, 1]) {
    for (let step = 1; step < total; step += 1) {
      const candidate = ordered[(index + offset * step + total * 4) % total];
      if (candidate.id === playerId) continue;
      if (candidate.alive) {
        result.push(candidate.id);
        break;
      }
    }
  }
  return [...new Set(result)];
}

export function currentStep(night: { currentIndex: number; steps: NightStep[] } | null): NightStep | null {
  if (!night) return null;
  return night.steps[night.currentIndex] ?? null;
}

export function availableRolesForDrunk(state: GameState): string[] {
  const dealt = new Set(state.players.map((player) => player.originalRole));
  const candidates = ROLE_DEFINITIONS.filter(
    (role) =>
      role.team === 'village' &&
      role.wake !== 'on_death' &&
      !['drunk', 'lycan', 'cupid', 'doppelganger', 'troublemaker', 'old_man', 'ghost'].includes(role.key) &&
      !dealt.has(role.key),
  );
  if (candidates.length === 0) return ['villager'];
  return candidates.map((role) => role.key);
}

/** Announces a death in daylight to everyone. The first of `deaths` is the one it was about. */
export function announceDayDeath(
  state: GameState,
  deaths: string[],
  cause: DayDeath['cause'] = 'other',
  byId: string | null = null,
): void {
  const [playerId, ...alsoDied] = deaths;
  if (!playerId) return;
  const announced = { id: crypto.randomUUID(), at: Date.now(), round: state.round, cause, playerId, byId, alsoDied };
  state.dayDeaths = [...(state.dayDeaths ?? []), announced].slice(-8);
}

export function addLog(state: GameState, type: string, detail: Record<string, unknown>): void {
  state.log.push({
    id: crypto.randomUUID(),
    at: Date.now(),
    type,
    detail,
  });
}

export function roleName(roleKey: string, language: 'en' | 'th'): string {
  const def = roleDefinition(roleKey);
  if (!def) return roleKey;
  return language === 'th' ? def.th : def.en;
}

export interface WinCheck {
  ended: boolean;
  winner: string | null;
  winners: string[];
  extraWinners: string[];
  reasonEn: string;
  reasonTh: string;
}

export function winningPlayerIds(state: GameState): string[] {
  if (state.phase !== 'ENDED' || state.winners.length === 0) return [];
  const winners = new Set(state.winners);
  const aliveWolves = alivePlayers(state).filter((player) => isActualWolf(player.role));
  const ids: string[] = [];
  for (const player of state.players) {
    const decided =
      (winners.has('wolf') &&
        isActualWolf(player.role) &&
        !(player.role === 'lone_wolf' && aliveWolves.some((other) => other.id !== player.id))) ||
      (winners.has('village') && roleDefinition(player.role)?.team === 'village') ||
      (winners.has('vampire') && isVampire(player.role)) ||
      (winners.has('cult') &&
        (state.cultMembers.includes(player.id) || player.originalRole === 'cult_leader' || player.role === 'cult_leader')) ||
      (winners.has('lovers') && Boolean(state.lovers?.includes(player.id))) ||
      (winners.has('lone_wolf') && player.role === 'lone_wolf') ||
      (winners.has('tanner') && (player.role === 'tanner' || player.originalRole === 'tanner')) ||
      (winners.has('hoodlum') && player.role === 'hoodlum');
    if (decided) ids.push(player.id);
  }
  return ids;
}

export function evaluateWin(state: GameState): WinCheck {
  const alive = alivePlayers(state);
  const extra = new Set(state.extraWinners);

  const tanner = state.players.find((player) => player.originalRole === 'tanner' || player.role === 'tanner');
  if (tanner && !tanner.alive) extra.add('tanner');

  const hoodlum = state.players.find((player) => player.role === 'hoodlum' && player.alive);
  if (hoodlum?.flags.hoodlumChoices?.length === 2) {
    const targets = hoodlum.flags.hoodlumChoices.map((id) => playerById(state, id));
    if (targets.every((target) => target && !target.alive)) extra.add('hoodlum');
  }

  const newExtra = [...extra].filter((name) => !state.extraWinners.includes(name));
  for (const name of newExtra) {
    state.extraWinners.push(name);
    addLog(state, 'winner.extra', { winner: name });
  }

  const baseWinners = () => [...new Set([...state.extraWinners])];

  if (alive.length === 0) {
    return { ended: true, winner: 'draw', winners: baseWinners(), extraWinners: [...state.extraWinners], reasonEn: 'No one is left alive.', reasonTh: 'ไม่มีผู้เล่นเหลืออยู่' };
  }

  const cultLeader = state.players.find((player) => player.originalRole === 'cult_leader');
  if (cultLeader) {
    const cultAlive = alive.filter((player) => state.cultMembers.includes(player.id) || player.role === 'cult_leader');
    if (cultAlive.length === alive.length) {
      return { ended: true, winner: 'cult', winners: [...new Set([...baseWinners(), 'cult'])], extraWinners: [...state.extraWinners], reasonEn: 'Every living player belongs to the cult.', reasonTh: 'ผู้เล่นที่ยังมีชีวิตทุกคนอยู่ในลัทธิ' };
    }
  }

  if (state.lovers && alive.length === 2) {
    const [a, b] = state.lovers.map((id) => playerById(state, id));
    if (a && b && a.alive && b.alive && mentalistTeam(a) !== mentalistTeam(b)) {
      return { ended: true, winner: 'lovers', winners: [...new Set([...baseWinners(), 'lovers'])], extraWinners: [...state.extraWinners], reasonEn: 'The two lovers are the last ones standing.', reasonTh: 'คู่รักสองคนเป็นผู้รอดชีวิตคนสุดท้าย' };
    }
  }

  const wolves = alive.filter((player) => isActualWolf(player.role));
  const vampires = alive.filter((player) => isVampire(player.role));
  const nonWolves = alive.filter((player) => !isActualWolf(player.role));
  const nonVampires = alive.filter((player) => !isVampire(player.role));

  if (wolves.length === 1 && wolves[0].role === 'lone_wolf' && alive.length <= 2) {
    return { ended: true, winner: 'lone_wolf', winners: [...new Set([...baseWinners(), 'lone_wolf'])], extraWinners: [...state.extraWinners], reasonEn: 'The Lone Wolf is the last Werewolf standing.', reasonTh: 'มนุษย์หมาป่าเดียวดายเป็นมนุษย์หมาป่าคนสุดท้าย' };
  }

  if (vampires.length > 0 && wolves.length === 0 && vampires.length >= nonVampires.length) {
    return { ended: true, winner: 'vampire', winners: [...new Set([...baseWinners(), 'vampire'])], extraWinners: [...state.extraWinners], reasonEn: 'The Vampires equal or outnumber the village.', reasonTh: 'แวมไพร์มีจำนวนเท่ากับหรือมากกว่าชาวบ้าน' };
  }

  if (wolves.length > 0 && vampires.length === 0 && wolves.length >= nonWolves.length) {
    return { ended: true, winner: 'wolf', winners: [...new Set([...baseWinners(), 'wolf'])], extraWinners: [...state.extraWinners], reasonEn: 'The Werewolves equal or outnumber the village.', reasonTh: 'มนุษย์หมาป่ามีจำนวนเท่ากับหรือมากกว่าชาวบ้าน' };
  }

  if (wolves.length === 0 && vampires.length === 0) {
    return { ended: true, winner: 'village', winners: [...new Set([...baseWinners(), 'village'])], extraWinners: [...state.extraWinners], reasonEn: 'Every Werewolf and Vampire is gone.', reasonTh: 'มนุษย์หมาป่าและแวมไพร์หมดไปแล้ว' };
  }

  return { ended: false, winner: null, winners: baseWinners(), extraWinners: [...state.extraWinners], reasonEn: '', reasonTh: '' };
}

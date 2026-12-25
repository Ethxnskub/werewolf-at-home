import { createDealtGame, beginNight, advanceNightStep, confirmNight, markPlayerReady } from '../server/game/engine';
import type { GameState, GamePlayer, GameSettings } from '../server/game/types';

export function defaultPlayers(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    seatNo: index + 1,
    connected: true,
    language: 'en' as const,
    tokenHash: `hash-${index + 1}`,
  }));
}

export function customGame(
  roles: string[],
  options: {
    start?: 'dealing' | 'night1' | 'night2';
    revealOnDeath?: boolean;
    amuletOn?: boolean;
    amuletHolderIndex?: number;
  } = {},
): GameState {
  const counts: Record<string, number> = {};
  for (const role of roles) counts[role] = (counts[role] ?? 0) + 1;
  const settings: GameSettings = {
    revealOnDeath: options.revealOnDeath ?? true,
    amuletOn: options.amuletOn ?? false,
  };
  const players = defaultPlayers(roles.length);
  const state = createDealtGame({
    gameId: `game-${Math.random().toString(36).slice(2)}`,
    roomId: 'room-test',
    roomCode: '482913',
    players,
    roleCounts: counts,
    settings,
  });
  state.players.forEach((player, index) => {
    player.role = roles[index];
    player.originalRole = roles[index];
    player.flags = {};
    player.ready = false;
  });
  state.cultMembers = state.players.filter((player) => player.role === 'cult_leader').map((player) => player.id);
  state.extraWinners = [];
  state.alphaConvertAvailable = false;
  state.packVictimsNextNight = 1;
  state.packBlockedNextNight = false;
  state.pendingVampireKill = null;
  state.pendingHunterShot = null;
  state.lovers = null;
  if (settings.amuletOn) {
    const index = options.amuletHolderIndex ?? 0;
    const holder = state.players[index] ?? state.players[0];
    state.amulet = { holderId: holder.id, previousHolders: [holder.id], destroyed: false, attacked: false };
  } else {
    state.amulet = null;
  }
  const start = options.start ?? 'dealing';
  if (start === 'night1') {
    beginNight(state, 1);
  } else if (start === 'night2') {
    beginNight(state, 2);
  }
  return state;
}

export function rolePlayer(state: GameState, role: string, index = 0): GamePlayer {
  const found = state.players.filter((player) => player.role === role || player.originalRole === role);
  const player = found[index];
  if (!player) throw new Error(`No player with role ${role}`);
  return player;
}

export function startRound(state: GameState, round: number): void {
  beginNight(state, round);
}

export function setStep(state: GameState, kind: string, actorIndex = 0): void {
  if (!state.night) throw new Error('No night state');
  const steps = state.night.steps.filter((step) => step.kind === kind);
  const step = steps[actorIndex] ?? steps[0];
  if (!step) throw new Error(`No step ${kind}; steps: ${state.night.steps.map((s) => s.kind).join(', ')}`);
  state.night.currentIndex = state.night.steps.indexOf(step);
}

export function finishToDawn(state: GameState): void {
  let guard = 0;
  while (state.phase === 'NIGHT' && guard < 80) {
    advanceNightStep(state);
    guard += 1;
  }
}

export function resolveAndConfirm(state: GameState): void {
  finishToDawn(state);
  if (state.phase === 'DAWN_REVIEW') confirmNight(state);
}

export function readyAll(state: GameState): void {
  for (const player of state.players) markPlayerReady(state, player.id);
}

export function aliveIds(state: GameState): string[] {
  return state.players.filter((player) => player.alive).map((player) => player.id);
}

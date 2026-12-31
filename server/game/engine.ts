import { randomInt } from 'node:crypto';
import { roleDefinition } from '../../shared/roles.js';
import type {
  DayState,
  GamePlayer,
  GameSettings,
  GameState,
  NightAction,
  NightResult,
  NightState,
} from './types.js';
import {
  addLog,
  alivePlayers,
  aliveActualWolves,
  currentStep,
  evaluateWin,
  isActualWolf,
  isAuraSpecial,
  isSeerWolfResult,
  isVampire,
  livingNeighborsForPi,
  mentalistTeam,
  nearestLivingNeighbors,
  playerById,
  roleName,
} from './helpers.js';
import {
  advanceNight,
  applyNightTransformationsOnSubmit,
  buildNightState,
  drunkReveal,
  ensurePackTargets,
  submitAction,
} from './night.js';

export const DAY_DURATION_MS = 10 * 60 * 1000;
export const VOTE_DURATION_MS = 60 * 1000;
export const NOMINATION_DURATION_MS = 45 * 1000;

export interface DealtPlayerInput {
  id: string;
  name: string;
  seatNo: number;
  connected: boolean;
  language: 'en' | 'th';
  tokenHash: string;
}

export interface StartGameInput {
  gameId: string;
  roomId: string;
  roomCode: string;
  players: DealtPlayerInput[];
  roleCounts: Record<string, number>;
  settings: GameSettings;
}

export function validateRoleSetup(
  playerCount: number,
  roleCounts: Record<string, number>,
  amuletOn: boolean,
): string | null {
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
  if (amuletOn && playerCount < 1) return 'The Amulet needs a player to hold it.';
  return null;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createDealtGame(input: StartGameInput): GameState {
  const error = validateRoleSetup(input.players.length, input.roleCounts, input.settings.amuletOn);
  if (error) throw new Error(error);
  const deck: string[] = [];
  for (const [roleKey, count] of Object.entries(input.roleCounts)) {
    for (let i = 0; i < count; i += 1) deck.push(roleKey);
  }
  const shuffled = shuffle(deck);
  const now = Date.now();
  const players: GamePlayer[] = input.players.map((player, index) => {
    const role = shuffled[index] ?? 'villager';
    return {
      ...player,
      role,
      originalRole: role,
      alive: true,
      ready: false,
      flags: {},
    };
  });
  const state: GameState = {
    id: input.gameId,
    roomId: input.roomId,
    roomCode: input.roomCode,
    phase: 'DEALING',
    round: 1,
    players,
    roleCounts: { ...input.roleCounts },
    settings: { ...input.settings },
    night: null,
    day: null,
    lovers: null,
    cultMembers: [],
    amulet: null,
    pendingVampireKill: null,
    packVictimsNextNight: 1,
    packBlockedNextNight: false,
    alphaConvertAvailable: false,
    extraWinners: [],
    winner: null,
    winners: [],
    endedReason: null,
    endedReasonTh: null,
    pendingHunterShot: null,
    log: [],
    createdAt: now,
    updatedAt: now,
  };
  if (input.settings.amuletOn && players.length > 0) {
    const holder = players[randomInt(0, players.length)];
    state.amulet = { holderId: holder.id, previousHolders: [holder.id], destroyed: false, attacked: false };
  }
  const cultLeader = players.find((player) => player.role === 'cult_leader');
  if (cultLeader) state.cultMembers = [cultLeader.id];
  addLog(state, 'game.dealt', { playerCount: players.length, roles: input.roleCounts });
  return state;
}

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
  if (state.phase === 'DEALING' && state.players.every((entry) => entry.ready)) beginNight(state, 1);
}

export function beginNight(state: GameState, round: number): void {
  state.round = round;
  state.phase = 'NIGHT';
  state.day = null;
  state.pendingHunterShot = null;
  state.night = buildNightState(state, round);
  addLog(state, 'night.begin', { round });
}

export function submitNightAction(
  state: GameState,
  actorId: string,
  action: Omit<NightAction, 'actorId'>,
): { ok: boolean; error?: string } {
  const step = state.night ? currentStep(state.night) : null;
  const role = playerById(state, actorId)?.role ?? null;
  const result = submitAction(state, actorId, action);
  if (!result.ok) return result;
  if (action.kind === 'amulet' || (state.night && currentStep(state.night)?.kind === 'amulet')) {
    applyNightTransformationsOnSubmit(state);
  }
  if (state.night) {
    const own = inspectNight(state, state.night).find((entry) => entry.actorId === actorId);
    if (own) {
      state.night.privateResults = { ...(state.night.privateResults ?? {}), [actorId]: own };
    }
  }
  const recorded = state.night?.actions[actorId];
  const found = state.night?.privateResults?.[actorId];
  addLog(state, 'night.action', {
    actorId,
    role,
    kind: step?.kind ?? action.kind,
    choice: recorded?.choice ?? null,
    targetIds: recorded?.targetIds?.length ? recorded.targetIds : recorded?.targetId ? [recorded.targetId] : [],
    healTargetId: recorded?.healTargetId ?? null,
    text: recorded?.text ?? null,
    resultEn: found?.resultEn ?? null,
    resultTh: found?.resultTh ?? null,
  });
  return { ok: true };
}

export function advanceNightStep(state: GameState): void {
  if (state.phase !== 'NIGHT' || !state.night) return;
  if (state.night.currentIndex >= state.night.steps.length) {
    finishNight(state);
    return;
  }
  const step = currentStep(state.night);
  if (step?.status === 'waiting' && !step.noteOnly && !step.meta?.identify) {
    const { actions } = state.night;
    addLog(state, 'night.skipped', {
      roleKey: step.roleKey,
      kind: step.kind,
      actorIds: step.actorIds.filter((id) => !actions[id]),
    });
  }
  advanceNight(state);
  if (state.night.currentIndex >= state.night.steps.length) {
    finishNight(state);
  }
}

export function finishNight(state: GameState): void {
  if (state.phase !== 'NIGHT' || !state.night) return;
  const result = resolveNight(state);
  const preview = structuredClone(state);
  const previewDeaths = applyDeaths(preview, result.deaths, { source: 'night', byDay: false });
  result.deaths = previewDeaths.deaths;
  state.phase = 'DAWN_REVIEW';
  state.night.resolved = result;
  state.night.confirmed = false;
  addLog(state, 'night.review', { deaths: result.deaths, attacks: result.attacks });
}

export function setNightDeaths(state: GameState, deathIds: string[]): { ok: boolean; error?: string } {
  if (state.phase !== 'DAWN_REVIEW' || !state.night?.resolved) return { ok: false, error: 'Night review is not open.' };
  const aliveIds = new Set(alivePlayers(state).map((player) => player.id));
  const unique = [...new Set(deathIds)].filter((id) => aliveIds.has(id));
  state.night.resolved.deaths = unique;
  addLog(state, 'night.review.edit', { deaths: unique });
  return { ok: true };
}

export function makeDayState(doubleElimination: boolean, state: GameState): DayState {
  const banished = state.players.find((player) => player.flags.banishedRound === state.round && player.alive);
  const silenced = state.players.find((player) => player.flags.silencedRound === state.round && player.alive);
  return {
    timerEndsAt: Date.now() + DAY_DURATION_MS,
    remainingMs: DAY_DURATION_MS,
    paused: false,
    nomination: null,
    nominationDeadline: null,
    voteDeadline: null,
    doubleElimination,
    banishedPlayerId: banished?.id ?? null,
    silencedPlayerId: silenced?.id ?? null,
    lastVoteResult: null,
    vampireKillTriggered: false,
  };
}

export function startDay(state: GameState, doubleElimination?: boolean): void {
  const double = doubleElimination ?? state.day?.doubleElimination ?? false;
  state.phase = 'DAY';
  state.pendingHunterShot = null;
  state.day = makeDayState(double, state);
  addLog(state, 'day.begin', { round: state.round, doubleElimination: double });
}

export function endGame(state: GameState, win: ReturnType<typeof evaluateWin>): void {
  state.phase = 'ENDED';
  state.winner = win.winner;
  state.winners = win.winners;
  state.endedReason = win.reasonEn;
  state.endedReasonTh = win.reasonTh;
  state.day = null;
  addLog(state, 'game.ended', { winner: win.winner, winners: win.winners, reason: win.reasonEn });
}

export function checkWinAndEnd(state: GameState): boolean {
  const win = evaluateWin(state);
  if (win.ended) {
    endGame(state, win);
    return true;
  }
  return false;
}

export interface DeathOutcome {
  deaths: string[];
  pendingHunter: boolean;
  changes: Array<{ playerId: string; from: string; to: string; reason: string }>;
}

/** Why a player died and who did it, for the event log. */
export interface DeathCause {
  cause: string;
  byIds: string[];
}

export function applyDeaths(
  state: GameState,
  initialDeathIds: string[],
  options: { source: string; byDay?: boolean; byIds?: string[]; causes?: Map<string, DeathCause> },
): DeathOutcome {
  const queue = [...new Set(initialDeathIds)];
  const deaths: string[] = [];
  const changes: Array<{ playerId: string; from: string; to: string; reason: string }> = [];
  const processed = new Set<string>();
  const causes = new Map(options.causes ?? []);
  const chain = (id: string, cause: string, byId: string) => {
    if (!causes.has(id)) causes.set(id, { cause, byIds: [byId] });
    queue.push(id);
  };

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (processed.has(id)) continue;
    processed.add(id);
    const player = playerById(state, id);
    if (!player || !player.alive) continue;
    const roleAtDeath = player.role;
    player.alive = false;
    player.flags.diedRound = state.round;
    player.flags.diedBy = options.source;
    deaths.push(id);
    addLog(state, 'player.died', {
      playerId: id,
      name: player.name,
      role: roleAtDeath,
      source: options.source,
      ...(causes.get(id) ?? { cause: options.source, byIds: options.byIds ?? [] }),
    });

    if (roleAtDeath === 'tanner' && !state.extraWinners.includes('tanner')) {
      state.extraWinners.push('tanner');
      addLog(state, 'winner.extra', { winner: 'tanner' });
    }
    if (roleAtDeath === 'wolf_cub') {
      state.packVictimsNextNight = 2;
    }
    if (roleAtDeath === 'diseased' && options.source === 'werewolf') {
      state.packBlockedNextNight = true;
    }
    if (options.byDay && isActualWolf(roleAtDeath)) {
      const alpha = state.players.find((entry) => entry.alive && entry.role === 'alpha_wolf' && !entry.flags.alphaPowerUsed);
      if (alpha) state.alphaConvertAvailable = true;
    }
    if (roleAtDeath === 'seer') {
      const apprentice = state.players.find((entry) => entry.alive && entry.role === 'apprentice_seer');
      if (apprentice) {
        apprentice.role = 'seer';
        changes.push({ playerId: apprentice.id, from: 'apprentice_seer', to: 'seer', reason: 'seer_died' });
        addLog(state, 'role.change', { playerId: apprentice.id, from: 'apprentice_seer', to: 'seer', reason: 'seer_died' });
      }
    }
    for (const other of state.players) {
      if (!other.alive || other.id === id) continue;
      if ((other.role === 'doppelganger' || other.originalRole === 'doppelganger') && other.flags.doppelTarget === id) {
        const from = other.role;
        if (from !== roleAtDeath) {
          other.role = roleAtDeath;
          other.flags.doppelTarget = undefined;
          changes.push({ playerId: other.id, from, to: roleAtDeath, reason: 'doppelganger' });
          addLog(state, 'role.change', { playerId: other.id, from, to: roleAtDeath, reason: 'doppelganger' });
        }
      }
    }
    if (state.lovers && state.lovers.includes(id)) {
      const otherId = state.lovers[0] === id ? state.lovers[1] : state.lovers[0];
      const other = playerById(state, otherId);
      if (other?.alive) {
        addLog(state, 'lover.chain', { from: id, to: otherId });
        chain(otherId, 'lover', id);
      }
    }
    if (roleAtDeath === 'mad_bomber' && !player.flags.madBomberResolved) {
      player.flags.madBomberResolved = true;
      const neighbors = nearestLivingNeighbors(state, id);
      addLog(state, 'bomber.chain', { playerId: id, neighbors });
      for (const neighborId of neighbors) chain(neighborId, 'bomber', id);
    }
    if (roleAtDeath === 'hunter' && !player.flags.hunterUsed && !state.pendingHunterShot) {
      state.pendingHunterShot = { hunterId: id, source: options.byDay ? 'vote' : 'night' };
    }
  }

  return { deaths, pendingHunter: Boolean(state.pendingHunterShot), changes };
}

function amuletDestroyedAfterAttack(state: GameState, night: NightState, blockedByAmulet: boolean): void {
  if (!blockedByAmulet || !state.amulet || state.amulet.destroyed) return;
  const amuletStep = night.steps.find((step) => step.kind === 'amulet');
  const actorId = amuletStep?.actorIds[0];
  const passed = actorId ? night.actions[actorId]?.choice === 'pass' : false;
  if (!passed) {
    state.amulet.destroyed = true;
    state.amulet.attacked = true;
    addLog(state, 'amulet.destroyed', { holderId: state.amulet.holderId });
  }
}

function inspectNight(
  state: GameState,
  night: NightState,
): NightResult['inspected'] {
  const inspected: NightResult['inspected'] = [];
  for (const step of night.steps) {
    const actorId = step.actorIds[0];
    const action = actorId ? night.actions[actorId] : undefined;
    if (!action || action.choice === 'skip' || action.choice === 'identify') continue;
    const actor = playerById(state, actorId);
    const target = playerById(state, action.targetId);
    if (!actor) continue;
    if (step.kind === 'seer' && target) {
      const yes = isSeerWolfResult(target);
      inspected.push({
        actorId,
        targetId: target.id,
        resultEn: yes ? 'Werewolf' : 'Not a Werewolf',
        resultTh: yes ? 'เป็นมนุษย์หมาป่า' : 'ไม่ใช่มนุษย์หมาป่า',
        tone: yes ? 'danger' : 'safe',
      });
    } else if (step.kind === 'mystic_seer' && target) {
      inspected.push({
        actorId,
        targetId: target.id,
        resultEn: roleName(target.role, 'en'),
        resultTh: roleName(target.role, 'th'),
        tone: isActualWolf(target.role) ? 'danger' : 'safe',
      });
    } else if (step.kind === 'aura_seer' && target) {
      const special = isAuraSpecial(target);
      inspected.push({
        actorId,
        targetId: target.id,
        resultEn: special ? 'Special role' : 'Plain Villager or Werewolf',
        resultTh: special ? 'บทบาทพิเศษ' : 'ชาวบ้านธรรมดาหรือมนุษย์หมาป่า',
        tone: 'neutral',
      });
    } else if (step.kind === 'sorcerer' && target) {
      const yes = target.role === 'seer' || target.role === 'mystic_seer';
      inspected.push({
        actorId,
        targetId: target.id,
        resultEn: yes ? 'Seer or Mystic Seer' : 'Not the Seer or Mystic Seer',
        resultTh: yes ? 'เทพพยากรณ์หรือเทพผู้รู้แจ้ง' : 'ไม่ใช่เทพพยากรณ์หรือเทพผู้รู้แจ้ง',
        tone: 'neutral',
      });
    } else if (step.kind === 'pi' && target) {
      const ids = livingNeighborsForPi(state, target.id);
      const found = ids.some((id) => {
        const p = playerById(state, id);
        return Boolean(p && (isActualWolf(p.role) || isVampire(p.role)));
      });
      inspected.push({
        actorId,
        targetId: target.id,
        resultEn: found ? 'Werewolf or Vampire nearby' : 'No Werewolf or Vampire nearby',
        resultTh: found ? 'มีมนุษย์หมาป่าหรือแวมไพร์อยู่ใกล้ ๆ' : 'ไม่มีมนุษย์หมาป่าหรือแวมไพร์อยู่ใกล้ ๆ',
        tone: found ? 'danger' : 'safe',
      });
    } else if (step.kind === 'mentalist') {
      const [aId, bId] = action.targetIds ?? [];
      const a = playerById(state, aId);
      const b = playerById(state, bId);
      if (a && b) {
        const same = mentalistTeam(a) === mentalistTeam(b);
        inspected.push({
          actorId,
          targetId: `${a.id},${b.id}`,
          resultEn: same ? 'Same team' : 'Different teams',
          resultTh: same ? 'อยู่ฝ่ายเดียวกัน' : 'อยู่คนละฝ่าย',
          tone: 'neutral',
        });
      }
    }
  }
  return inspected;
}

function resolveNight(state: GameState): NightResult {
  const night = state.night!;
  const result: NightResult = { attacks: [], deaths: [], saved: [], changes: [], notes: [], inspected: [] };
  const protections = new Map<string, string>();
  const addProtection = (targetId: string | undefined | null, by: string) => {
    if (targetId && !protections.has(targetId)) protections.set(targetId, by);
  };
  const actionsOfKind = (kind: string) => {
    const step = night.steps.find((entry) => entry.kind === kind);
    if (!step) return [];
    return step.actorIds.map((id) => night.actions[id]).filter(Boolean) as NightAction[];
  };

  const bodyguardAction = actionsOfKind('bodyguard')[0];
  if (bodyguardAction && bodyguardAction.choice !== 'skip') addProtection(bodyguardAction.targetId, 'bodyguard');
  const priestAction = actionsOfKind('priest')[0];
  if (priestAction && priestAction.choice !== 'skip') {
    addProtection(priestAction.targetId, 'priest');
    const priest = playerById(state, priestAction.actorId);
    if (priest) priest.flags.priestUsed = true;
  }
  const witchAction = actionsOfKind('witch')[0];
  if (witchAction && (witchAction.choice === 'heal' || witchAction.choice === 'both')) {
    addProtection(witchAction.healTargetId ?? witchAction.targetId ?? night.packTargets[0], 'witch');
  }
  const magicianAction = actionsOfKind('magician')[0];
  if (magicianAction && (magicianAction.choice === 'heal' || magicianAction.choice === 'both')) {
    addProtection(magicianAction.healTargetId ?? magicianAction.targetId ?? night.packTargets[0], 'magician');
  }

  const attacks: Array<{ targetId: string; source: string }> = [];
  const packTargets = ensurePackTargets(state);
  const packBlocked = state.packBlockedNextNight;
  if (state.round > 1 && !packBlocked) {
    for (const targetId of packTargets) attacks.push({ targetId, source: 'werewolf' });
  } else if (packBlocked) {
    result.notes.push({ en: 'The Diseased blocks all pack attacks tonight.', th: 'ผู้ป่วยติดเชื้อขัดขวางการโจมตีของฝูงหมาป่าในคืนนี้' });
  }

  const alpha = state.players.find((player) => player.alive && player.role === 'alpha_wolf' && !player.flags.alphaPowerUsed);
  const alphaConvert = Boolean(night.alphaConvert && alpha && packTargets[0]);

  if (state.round > 1) {
    const vampireActions = actionsOfKind('vampire').filter((action) => action.targetId && action.choice !== 'skip' && action.choice !== 'identify');
    if (vampireActions.length > 0) {
      const counts = new Map<string, number>();
      for (const action of vampireActions) counts.set(action.targetId!, (counts.get(action.targetId!) ?? 0) + 1);
      const [topTarget] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      if (topTarget) {
        state.pendingVampireKill = {
          targetId: topTarget,
          round: state.round,
          byIds: vampireActions.filter((action) => action.targetId === topTarget).map((action) => action.actorId),
        };
        result.notes.push({ en: 'The vampire victim will die at the first seconded nomination tomorrow or at day end.', th: 'เหยื่อแวมไพร์จะตายเมื่อมีการเสนอชื่อที่มีผู้สนับสนุนในวันพรุ่งนี้ หรือเมื่อสิ้นสุดวัน' });
      }
    }
  }

  const huntressAction = actionsOfKind('huntress')[0];
  if (huntressAction && huntressAction.choice !== 'skip' && huntressAction.targetId) {
    attacks.push({ targetId: huntressAction.targetId, source: 'huntress' });
  }
  for (const [source, potionAction] of [
    ['witch', witchAction],
    ['magician', magicianAction],
  ] as const) {
    if (!potionAction || (potionAction.choice !== 'kill' && potionAction.choice !== 'both')) continue;
    const target = playerById(state, potionAction.targetId);
    if (target?.alive) attacks.push({ targetId: target.id, source });
  }
  const revealerAction = actionsOfKind('revealer')[0];
  if (revealerAction && revealerAction.choice !== 'skip' && revealerAction.targetId) {
    const target = playerById(state, revealerAction.targetId);
    if (target && isActualWolf(target.role)) attacks.push({ targetId: target.id, source: 'revealer' });
    else attacks.push({ targetId: revealerAction.actorId, source: 'revealer_backfire' });
  }
  const oldMan = state.players.find((player) => player.alive && player.role === 'old_man' && !player.flags.oldManTriggered);
  if (oldMan && state.round === aliveActualWolves(state).length + 1) {
    oldMan.flags.oldManTriggered = true;
    attacks.push({ targetId: oldMan.id, source: 'old_man' });
  }
  for (const player of state.players) {
    if (player.alive && player.role === 'tough_guy' && player.flags.delayedDeathRound === state.round) {
      attacks.push({ targetId: player.id, source: 'tough_guy_delayed' });
    }
  }
  const ghost = state.players.find((player) => player.alive && player.role === 'ghost');
  const ghostDiesTonight = state.round === 1 && Boolean(ghost);

  for (const step of night.steps) {
    if (step.kind === 'spellcaster') {
      const action = night.actions[step.actorIds[0]];
      const target = playerById(state, action?.targetId);
      if (target?.alive) {
        target.flags.silencedRound = state.round;
        result.notes.push({ en: `${target.name} is silenced for the next day.`, th: `${target.name} ถูกปิดปากในวันพรุ่งนี้` });
      }
    }
    if (step.kind === 'old_hag') {
      const action = night.actions[step.actorIds[0]];
      const target = playerById(state, action?.targetId);
      if (target?.alive) {
        target.flags.banishedRound = state.round;
        result.notes.push({ en: `${target.name} is sent away for the day.`, th: `${target.name} ถูกส่งออกจากหมู่บ้านในวันนี้` });
      }
    }
    if (step.kind === 'troublemaker') {
      const action = night.actions[step.actorIds[0]];
      if (action?.choice === 'use') {
        result.notes.push({ en: 'The Troublemaker caused two eliminations tomorrow.', th: 'ตัวป่วนทำให้พรุ่งนี้มีการขับออกสองคน' });
      }
    }
    if (step.kind === 'doppelganger') {
      const action = night.actions[step.actorIds[0]];
      if (action?.targetId) {
        result.notes.push({ en: 'Doppelgänger recorded. The target must not speak of it.', th: 'ภูตจำแลงบันทึกเป้าหมายแล้ว เป้าหมายต้องไม่พูดถึงเรื่องนี้' });
      }
    }
    if (step.kind === 'cupid') {
      const action = night.actions[step.actorIds[0]];
      const [firstId, secondId] = action?.targetIds ?? [];
      const first = playerById(state, firstId);
      const second = playerById(state, secondId);
      if (first?.alive && second?.alive && first.id !== second.id) {
        state.lovers = [first.id, second.id];
        first.flags.lovers = [first.id, second.id];
        second.flags.lovers = [first.id, second.id];
        result.notes.push({
          en: `Cupid linked ${first.name} and ${second.name} as lovers.`,
          th: `กามเทพเชื่อม ${first.name} และ ${second.name} เป็นคู่รัก`,
        });
      }
    }
    if (step.kind === 'cult_leader') {
      const action = night.actions[step.actorIds[0]];
      const target = playerById(state, action?.targetId);
      if (target?.alive && !state.cultMembers.includes(target.id) && target.role !== 'cult_leader') {
        state.cultMembers.push(target.id);
        target.flags.cultMember = true;
        target.flags.cultJoinedRound = state.round;
        result.notes.push({ en: `${target.name} joined the cult.`, th: `${target.name} เข้าร่วมลัทธิแล้ว` });
      }
    }
    if (step.kind === 'ghost') {
      const action = night.actions[step.actorIds[0]];
      if (action?.text) {
        const actor = playerById(state, step.actorIds[0]);
        if (actor) {
          actor.flags.ghostLetter = action.text;
          actor.flags.ghostLetters = [...(actor.flags.ghostLetters ?? []), action.text];
          result.notes.push({ en: `Ghost letter: “${action.text}”`, th: `จดหมายจากพรายกระซิบ: “${action.text}”` });
        }
      }
    }
  }

  const pendingDeaths = new Set<string>();
  const amuletHolderId = state.amulet && !state.amulet.destroyed ? state.amulet.holderId : null;
  let amuletBlocked = false;
  let alphaConverted = false;

  for (const attack of attacks) {
    const target = playerById(state, attack.targetId);
    if (!target || !target.alive) continue;
    if (pendingDeaths.has(target.id)) {
      result.attacks.push({ targetId: target.id, source: attack.source, blockedBy: 'already_dead' });
      continue;
    }
    const record: { targetId: string; source: string; blockedBy?: string; convertedTo?: string; delayed?: boolean } = {
      targetId: target.id,
      source: attack.source,
    };

    if (amuletHolderId && target.id === amuletHolderId) {
      record.blockedBy = 'amulet';
      amuletBlocked = true;
      result.attacks.push(record);
      result.saved.push({ targetId: target.id, by: 'amulet' });
      continue;
    }
    if (attack.source === 'werewolf' && target.role === 'vampire') {
      record.blockedBy = 'vampire';
      result.attacks.push(record);
      result.saved.push({ targetId: target.id, by: 'vampire' });
      continue;
    }
    if (protections.has(target.id)) {
      record.blockedBy = protections.get(target.id);
      result.attacks.push(record);
      result.saved.push({ targetId: target.id, by: protections.get(target.id)! });
      continue;
    }
    if (attack.source === 'werewolf' && alphaConvert && alpha && target.id === packTargets[0] && !isActualWolf(target.role)) {
      const from = target.role;
      target.role = 'werewolf';
      alpha.flags.alphaPowerUsed = true;
      alpha.flags.alphaConvertRound = state.round;
      state.alphaConvertAvailable = false;
      alphaConverted = true;
      record.blockedBy = 'alpha_convert';
      record.convertedTo = 'werewolf';
      result.attacks.push(record);
      result.changes.push({ playerId: target.id, from, to: 'werewolf', reason: 'alpha_wolf' });
      result.saved.push({ targetId: target.id, by: 'alpha_wolf' });
      addLog(state, 'role.change', { playerId: target.id, from, to: 'werewolf', reason: 'alpha_wolf' });
      continue;
    }
    if ((attack.source === 'werewolf' || attack.source === 'vampire') && target.role === 'cursed') {
      const newRole = attack.source === 'werewolf' ? 'werewolf' : 'vampire';
      target.role = newRole;
      target.flags.cursedConverted = true;
      record.blockedBy = 'cursed';
      record.convertedTo = newRole;
      result.attacks.push(record);
      result.changes.push({ playerId: target.id, from: 'cursed', to: newRole, reason: 'cursed' });
      result.saved.push({ targetId: target.id, by: 'cursed' });
      addLog(state, 'role.change', { playerId: target.id, from: 'cursed', to: newRole, reason: 'cursed' });
      continue;
    }
    if (attack.source === 'werewolf' && target.role === 'tough_guy') {
      target.flags.delayedDeathRound = state.round + 1;
      record.blockedBy = 'tough_guy';
      record.delayed = true;
      result.attacks.push(record);
      result.saved.push({ targetId: target.id, by: 'tough_guy' });
      continue;
    }
    pendingDeaths.add(target.id);
    result.attacks.push(record);
  }

  if (ghostDiesTonight && ghost && !pendingDeaths.has(ghost.id)) {
    pendingDeaths.add(ghost.id);
    result.notes.push({ en: 'The Ghost dies on night one as the rules require.', th: 'พรายกระซิบตายในคืนแรกตามกฎ' });
  }

  amuletDestroyedAfterAttack(state, night, amuletBlocked);
  if (alphaConverted) state.alphaConvertAvailable = false;
  drunkReveal(state);
  result.inspected = inspectNight(state, night);
  result.deaths = [...pendingDeaths].filter((id) => {
    const target = playerById(state, id);
    return Boolean(target?.alive);
  });
  return result;
}

function attackersOf(night: NightState, attack: { targetId: string; source: string }): string[] {
  const kind = attack.source === 'werewolf' ? 'pack' : attack.source;
  return Object.values(night.actions)
    .filter(
      (action) =>
        action.kind === kind &&
        action.choice !== 'skip' &&
        (action.targetId === attack.targetId || Boolean(action.targetIds?.includes(attack.targetId))),
    )
    .map((action) => action.actorId);
}

function nightCauses(state: GameState, night: NightState, result: NightResult): Map<string, DeathCause> {
  const causes = new Map<string, DeathCause>();
  for (const id of result.deaths) {
    const attack = result.attacks.find((entry) => entry.targetId === id && !entry.blockedBy);
    if (attack) causes.set(id, { cause: attack.source, byIds: attackersOf(night, attack) });
    else if (state.round === 1 && playerById(state, id)?.role === 'ghost') causes.set(id, { cause: 'ghost', byIds: [] });
    else causes.set(id, { cause: 'night', byIds: [] });
  }
  return causes;
}

export function confirmNight(state: GameState): { ok: boolean; error?: string } {
  if (state.phase !== 'DAWN_REVIEW' || !state.night?.resolved) return { ok: false, error: 'No night review is ready.' };
  const night = state.night;
  const result = night.resolved;
  if (!result) return { ok: false, error: 'No night review is ready.' };
  const doubleElimination = night.steps.some((step) => {
    if (step.kind !== 'troublemaker') return false;
    return step.actorIds.some((id) => night.actions[id]?.choice === 'use');
  });

  state.packBlockedNextNight = false;
  state.packVictimsNextNight = 1;
  state.alphaConvertAvailable = false;
  for (const attack of result.attacks) {
    if (!attack.blockedBy || attack.blockedBy === 'already_dead' || result.deaths.includes(attack.targetId)) continue;
    addLog(state, 'attack.blocked', {
      targetId: attack.targetId,
      source: attack.source,
      byIds: attackersOf(night, attack),
      blockedBy: attack.blockedBy,
      convertedTo: attack.convertedTo ?? null,
    });
  }
  const outcome = applyDeaths(state, result.deaths, {
    source: 'night',
    byDay: false,
    causes: nightCauses(state, night, result),
  });
  result.deaths = outcome.deaths;
  result.changes.push(...outcome.changes);
  const diseasedPackDeath = result.attacks.some((attack) => {
    if (attack.source !== 'werewolf' || attack.blockedBy) return false;
    if (!outcome.deaths.includes(attack.targetId)) return false;
    const target = playerById(state, attack.targetId);
    return target?.originalRole === 'diseased' || target?.role === 'diseased';
  });
  if (diseasedPackDeath) {
    state.packBlockedNextNight = true;
    result.notes.push({ en: 'The Diseased was killed by the pack. Their next attack is blocked.', th: 'ผู้ป่วยติดเชื้อถูกฝูงหมาป่าสังหาร การโจมตีครั้งถัดไปจะถูกขัดขวาง' });
  }
  night.confirmed = true;
  addLog(state, 'night.confirm', { deaths: outcome.deaths });

  if (outcome.pendingHunter) {
    state.phase = 'DAWN_REVIEW';
    state.day = makeDayState(doubleElimination, state);
    if (state.day) state.day.paused = true;
    return { ok: true };
  }
  if (checkWinAndEnd(state)) return { ok: true };
  startDay(state, doubleElimination);
  return { ok: true };
}

export {
  afterElimination,
  castVote,
  eligibleVoters,
  endDay,
  endDayTally,
  extendDay,
  nominate,
  pauseDay,
  resolveVote,
  secondNomination,
  tickGame,
  voteToEndDay,
  voteWeight,
} from './day.js';
export { hunterShoot, judgeTeenageWerewolf, overrideKill, overrideRevive, overrideKickPlayer, overrideSetRole, overrideEndGame } from './moderator.js';



import { roleDefinition } from '../../shared/roles.js';
import type {
  NightWaitView,
  PlayerAllyView,
  PlayerDayView,
  PlayerGameOverView,
  PlayerListEntryView,
  PlayerNightPromptView,
  PlayerNightResultView,
  PlayerNominationView,
  PlayerPendingHunterView,
  PlayerView,
} from '../../shared/views.js';
import type { GamePlayer, GameState, Phase } from '../game/types.js';
import {
  canSpeakToday,
  canVoteToday,
  voterCount,
  currentStep,
  isBanished,
  isWolf,
  isSilenced,
  isVampire,
  seatOrder,
} from '../game/helpers.js';
import { endDayTally } from '../game/engine.js';
import { winningPlayerIds } from '../game/win.js';
import { gameAwards } from '../game/awards.js';
import type { PlayerRecord, RoomRecord } from '../store.js';
import { buildDawnSummary, buildDayDeaths, buildVoteOut, buildGameRoles, remainingForDay, roleDisplay, timerTotalForDay } from './common.js';
import { voteWeightFor } from './moderator.js';
import { ghostChatAccess } from '../ghostChat.js';

/**
 * Players who are out follow the rest of the game like the moderator does. Not yet
 * for the Ghost, who still writes to the living, or for a Hunter about to shoot.
 */
function knowsAllRoles(state: GameState, self: GamePlayer): boolean {
  return ghostChatAccess(state, self.id) === 'open';
}

function selfDisplayRole(player: GamePlayer, phase: Phase): string | null {
  if (phase === 'LOBBY') return null;
  if (player.role === 'drunk' && !player.flags.drunkRevealed) return 'villager';
  return player.role;
}

function buildAllies(state: GameState, self: GamePlayer): PlayerAllyView[] {
  const role = self.role;
  const allyIds: string[] = [];
  if (isWolf(role) || role === 'minion') {
    for (const player of state.players) {
      if (player.id !== self.id && isWolf(player.role)) allyIds.push(player.id);
    }
  } else if (isVampire(role)) {
    for (const player of state.players) {
      if (player.id !== self.id && isVampire(player.role)) allyIds.push(player.id);
    }
  } else if (role === 'mason') {
    for (const player of state.players) {
      if (player.id !== self.id && player.role === 'mason') allyIds.push(player.id);
    }
  }
  const unique = [...new Set(allyIds)];
  const map = new Map(state.players.map((player) => [player.id, player]));
  return unique
    .map((id) => map.get(id))
    .filter((player): player is GamePlayer => Boolean(player))
    .sort((a, b) => a.seatNo - b.seatNo)
    .map((player) => {
      const names = roleDisplay(player.role);
      return {
        id: player.id,
        name: player.name,
        roleKey: player.role,
        roleNameEn: names.en,
        roleNameTh: names.th,
      };
    });
}

function buildPlayerNightWait(state: GameState, self: GamePlayer): NightWaitView | null {
  if (state.phase !== 'NIGHT' || !state.night) return null;
  const step = currentStep(state.night);
  if (!step) return null;
  if (step.actorIds.includes(self.id)) return null;
  if (self.role === 'ghost' && step.kind === 'ghost') return null;
  return {
    labelEn: step.labelEn,
    labelTh: step.labelTh,
    scriptEn: step.scriptEn,
    scriptTh: step.scriptTh,
  };
}

function buildPlayerNightPrompt(
  state: GameState,
  self: GamePlayer,
): PlayerNightPromptView | null {
  if (state.phase !== 'NIGHT' || !state.night) return null;
  const step = currentStep(state.night);
  if (!step) return null;
  const isGhost = self.role === 'ghost';
  const isActor = step.actorIds.includes(self.id);
  if (!isActor && !(isGhost && step.kind === 'ghost')) return null;
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
  const legalTargets = step.legalTargets
    .map((id) => playerMap.get(id))
    .filter((player): player is GamePlayer => Boolean(player))
    .map((player) => ({ id: player.id, name: player.name, seatNo: player.seatNo }));
  const action = state.night.actions[self.id];
  const showPackTargets = step.kind === 'witch' || step.kind === 'magician';
  const packTargets = showPackTargets
    ? state.night.packTargets
        .map((id) => playerMap.get(id))
        .filter((player): player is GamePlayer => Boolean(player))
        .map((player) => ({ id: player.id, name: player.name }))
    : [];
  return {
    stepId: step.id,
    kind: step.kind,
    labelEn: step.labelEn,
    labelTh: step.labelTh,
    scriptEn: step.scriptEn,
    scriptTh: step.scriptTh,
    legalTargets,
    pickCount: step.meta?.pickCount ?? 1,
    identify: Boolean(step.meta?.identify),
    packDouble: Boolean(step.meta?.packDouble),
    alphaCanConvert: Boolean(step.meta?.alphaCanConvert),
    packBlocked: Boolean(step.meta?.packBlocked),
    optional: Boolean(step.optional),
    submitted: Boolean(action),
    submittedChoice: action?.choice ?? null,
    packTargets,
    canHeal:
      (step.kind === 'witch' && !self.flags.witchHealUsed) ||
      (step.kind === 'magician' && !self.flags.magicianHealUsed),
    canKill:
      (step.kind === 'witch' && !self.flags.witchKillUsed) ||
      (step.kind === 'magician' && !self.flags.magicianKillUsed),
  };
}

function buildNightResult(state: GameState, self: GamePlayer): PlayerNightResultView | null {
  const resolved = state.night?.resolved;
  const liveEntry = state.night?.privateResults?.[self.id];
  const inspected = resolved
    ? resolved.inspected.filter((entry) => entry.actorId === self.id)
    : liveEntry
      ? [liveEntry]
      : [];
  if (inspected.length === 0) return null;
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
  return {
    round: state.round,
    live: !resolved,
    inspected: inspected.map((entry) => ({
      targetId: entry.targetId,
      targetName: entry.targetId.includes(',')
        ? entry.targetId
            .split(',')
            .map((id) => playerMap.get(id)?.name ?? 'Unknown')
            .join(' & ')
        : playerMap.get(entry.targetId)?.name ?? 'Unknown',
      resultEn: entry.resultEn,
      resultTh: entry.resultTh,
      tone: entry.tone,
    })),
  };
}

function buildPlayerDay(state: GameState, self: GamePlayer, now: number): PlayerDayView | null {
  const day = state.day;
  if (!day) return null;
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
  const nomination = day.nomination;
  const canSpeak = canSpeakToday(state, self);
  const canVote = canVoteToday(state, self);
  const votingOpen =
    state.phase === 'VOTING' && nomination?.status === 'voting';
  const canVoteLive = votingOpen && canVote && self.role !== 'idiot';
  const canVoteDie = votingOpen && canVote && self.role !== 'pacifist';
  const eligibleCount = voterCount(state);
  let nominationView: PlayerNominationView | null = null;
  if (nomination) {
    const nominee = playerMap.get(nomination.nomineeId);
    const nominator = playerMap.get(nomination.nominatorId);
    const seconder = nomination.seconderId ? playerMap.get(nomination.seconderId) : undefined;
    nominationView = {
      id: nomination.id,
      nominee: { id: nomination.nomineeId, name: nominee?.name ?? 'Unknown' },
      nominator: { id: nomination.nominatorId, name: nominator?.name ?? 'Unknown' },
      seconder: seconder
        ? { id: seconder.id, name: seconder.name }
        : nomination.seconderId
          ? { id: nomination.seconderId, name: 'Unknown' }
          : null,
      status: nomination.status,
      myVote: nomination.votes[self.id] ?? null,
      votesCast: Object.keys(nomination.votes).length,
      eligibleCount,
      myWeight: voteWeightFor(self),
    };
  }
  const canNominate =
    state.phase === 'DAY' && canSpeak && !nomination && self.alive;
  const canSecond =
    state.phase === 'DAY' &&
    Boolean(nomination) &&
    nomination?.status === 'nominated' &&
    canSpeak &&
    self.id !== nomination?.nominatorId &&
    self.id !== nomination?.nomineeId;
  const { voterIds, needed } = endDayTally(state);
  return {
    endVote: {
      votes: voterIds.length,
      needed,
      mine: voterIds.includes(self.id),
      open: state.phase === 'DAY' && !nomination && canVote,
    },
    timerEndsAt: day.timerEndsAt,
    remainingMs: remainingForDay(day, now),
    timerTotalMs: timerTotalForDay(state, day),
    paused: day.paused,
    canSpeak,
    canVote,
    canNominate,
    canSecond,
    canVoteLive,
    canVoteDie,
    silenced: isSilenced(state, self),
    banished: isBanished(state, self),
    nomination: nominationView,
    nominationDeadline: day.nominationDeadline ?? null,
    voteDeadline: day.voteDeadline,
    doubleElimination: day.doubleElimination,
    lastVoteResult: day.lastVoteResult,
  };
}

function buildPendingHunterShot(
  state: GameState,
  self: GamePlayer,
): PlayerPendingHunterView | null {
  const pending = state.pendingHunterShot;
  if (!pending) return null;
  const legalTargets = seatOrder(state)
    .filter((player) => player.alive && player.id !== pending.hunterId)
    .map((player) => ({ id: player.id, name: player.name, seatNo: player.seatNo }));
  return {
    canShoot: pending.hunterId === self.id,
    legalTargets,
  };
}

export function buildGameOver(state: GameState): PlayerGameOverView | null {
  if (state.phase !== 'ENDED') return null;
  return {
    winner: state.winner,
    winners: [...state.winners],
    winnerPlayerIds: winningPlayerIds(state),
    endedReasonEn: state.endedReason,
    endedReasonTh: state.endedReasonTh,
    awards: gameAwards(state),
    allRoles: seatOrder(state).map((player) => {
      const names = roleDisplay(player.role);
      return {
        id: player.id,
        name: player.name,
        seatNo: player.seatNo,
        alive: player.alive,
        roleKey: player.role,
        roleNameEn: names.en,
        roleNameTh: names.th,
      };
    }),
    log: state.log.map((entry) => ({
      id: entry.id,
      at: entry.at,
      type: entry.type,
      detail: { ...entry.detail },
    })),
  };
}

export function buildLobbyPlayerView(
  room: RoomRecord,
  player: PlayerRecord,
  records: PlayerRecord[],
): PlayerView {
  const ordered = [...records].sort((a, b) => a.seatNo - b.seatNo);
  return {
    role: 'player',
    roomCode: room.code,
    phase: 'LOBBY',
    round: 0,
    settings: { revealOnDeath: room.revealOnDeath, amuletOn: room.amuletOn },
    gameRoles: [],
    you: {
      id: player.id,
      name: player.name,
      seatNo: player.seatNo,
      alive: true,
      ready: false,
      roleKey: null,
      roleNameEn: null,
      roleNameTh: null,
      team: null,
      descriptionEn: null,
      descriptionTh: null,
      isSilenced: false,
      isBanished: false,
      voteWeight: 1,
    },
    players: ordered.map((entry) => ({
      id: entry.id,
      name: entry.name,
      seatNo: entry.seatNo,
      connected: entry.connected,
      avatar: entry.avatar,
      alive: true,
    })),
    allies: [],
    dawn: null,
    nightWait: null,
    nightPrompt: null,
    nightResult: null,
    day: null,
    pendingHunterShot: null,
    voteOut: null,
    dayDeaths: [],
    game: null,
    message: null,
  };
}

export function buildPlayerView(
  room: RoomRecord,
  state: GameState,
  playerId: string,
  records: PlayerRecord[],
  now: number = Date.now(),
): PlayerView | null {
  const self = state.players.find((player) => player.id === playerId);
  if (!self) return null;
  const recordMap = new Map(records.map((record) => [record.id, record]));
  const seesAllRoles = knowsAllRoles(state, self);
  const displayKey = seesAllRoles ? self.role : selfDisplayRole(self, state.phase);
  const def = displayKey ? roleDefinition(displayKey) : undefined;
  const revealOnDeath = state.settings.revealOnDeath;
  const players: PlayerListEntryView[] = seatOrder(state).map((player) => {
    const record = recordMap.get(player.id);
    const entry: PlayerListEntryView = {
      id: player.id,
      name: player.name,
      seatNo: player.seatNo,
      connected: record?.connected ?? player.connected,
      avatar: record?.avatar ?? null,
      alive: player.alive,
    };
    if (seesAllRoles || state.phase === 'ENDED' || (revealOnDeath && !player.alive)) {
      let roleKey = player.role;
      if (!seesAllRoles && player.role === 'drunk' && !player.flags.drunkRevealed) roleKey = 'villager';
      const names = roleDisplay(roleKey);
      entry.roleKey = roleKey;
      entry.roleNameEn = names.en;
      entry.roleNameTh = names.th;
    }
    return entry;
  });
  return {
    role: 'player',
    roomCode: room.code,
    phase: state.phase,
    round: state.round,
    settings: { ...state.settings },
    gameRoles: buildGameRoles(state.roleCounts),
    you: {
      id: self.id,
      name: self.name,
      seatNo: self.seatNo,
      alive: self.alive,
      ready: self.ready,
      roleKey: displayKey,
      roleNameEn: displayKey ? roleDisplay(displayKey).en : null,
      roleNameTh: displayKey ? roleDisplay(displayKey).th : null,
      team: def?.team ?? null,
      descriptionEn: def?.descriptionEn ?? null,
      descriptionTh: def?.descriptionTh ?? null,
      isSilenced: isSilenced(state, self),
      isBanished: isBanished(state, self),
      voteWeight: voteWeightFor(self),
    },
    players,
    allies: buildAllies(state, self),
    dawn: buildDawnSummary(state),
    nightWait: buildPlayerNightWait(state, self),
    nightPrompt: buildPlayerNightPrompt(state, self),
    nightResult: buildNightResult(state, self),
    day: buildPlayerDay(state, self, now),
    pendingHunterShot: buildPendingHunterShot(state, self),
    voteOut: buildVoteOut(state, seesAllRoles),
    dayDeaths: buildDayDeaths(state, seesAllRoles),
    game: buildGameOver(state),
    message: null,
  };
}

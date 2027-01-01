import { gameAwards } from '../game/awards.js';
import type {
  ModeratorDayView,
  ModeratorNightActionView,
  ModeratorNightStepView,
  ModeratorNightView,
  ModeratorNominationView,
  ModeratorView,
} from '../../shared/views.js';
import type { GamePlayer, GameState, Language, NightStep } from '../game/types.js';
import {
  canVoteToday,
  currentStep,
  isBanished,
  isSilenced,
  seatOrder,
} from '../game/helpers.js';
import { endDayTally } from '../game/engine.js';
import { winningPlayerIds } from '../game/win.js';
import type { PlayerRecord, ReconnectRequestRecord, RoomRecord, SnapshotSummary, SpectatorRecord } from '../store.js';
import { buildDawnSummary,
  buildDayDeaths, buildVoteOut, remainingForDay, roleDisplay, timerTotalForDay } from './common.js';

function buildModeratorNomination(
  state: GameState,
  now: number,
): ModeratorNominationView | null {
  const day = state.day;
  if (!day) return null;
  void now;
  const nomination = day.nomination;
  if (!nomination) return null;
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
  const eligibleVoters = seatOrder(state)
    .filter((player) => canVoteToday(state, player))
    .map((player) => ({
      id: player.id,
      name: player.name,
      hasVoted: Boolean(nomination.votes[player.id]),
      voteWeight: voteWeightFor(player),
    }));
  return {
    id: nomination.id,
    nomineeId: nomination.nomineeId,
    nomineeName: playerMap.get(nomination.nomineeId)?.name ?? 'Unknown',
    nominatorId: nomination.nominatorId,
    nominatorName: playerMap.get(nomination.nominatorId)?.name ?? 'Unknown',
    seconderId: nomination.seconderId ?? null,
    seconderName: nomination.seconderId ? playerMap.get(nomination.seconderId)?.name ?? 'Unknown' : null,
    status: nomination.status,
    votes: { ...nomination.votes },
    voteWeights: { ...nomination.voteWeights },
    result: nomination.result ?? null,
    eligibleVoters,
  };
}

export function voteWeightFor(player: GamePlayer): number {
  return player.role === 'mayor' ? 2 : 1;
}

function buildModeratorNight(state: GameState): ModeratorNightView | null {
  const night = state.night;
  if (!night) return null;
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
  const nameOf = (id: string | null | undefined): string | null => {
    if (!id) return null;
    return playerMap.get(id)?.name ?? null;
  };
  const steps: ModeratorNightStepView[] = night.steps.map((step: NightStep, index) => {
    const actorActions = step.actorIds
      .map((actorId) => ({ actorId, action: night.actions[actorId] }))
      .filter((entry): entry is { actorId: string; action: NonNullable<typeof entry.action> } =>
        Boolean(entry.action),
      );
    const actions: ModeratorNightActionView[] = actorActions.map(({ actorId, action }) => {
      const targetId = action.targetId ?? null;
      const targetIds = action.targetIds ?? [];
      const firstTarget = targetId ?? targetIds[0] ?? null;
      const entry: ModeratorNightActionView = {
        actorId,
        actorName: nameOf(actorId) ?? 'Unknown',
        targetId,
        targetIds: [...targetIds],
        targetName: nameOf(firstTarget),
      };
      if (action.choice !== undefined) entry.choice = action.choice;
      if (action.text !== undefined) entry.text = action.text;
      return entry;
    });
    const reviewed = state.phase === 'DAWN_REVIEW';
    return {
      id: step.id,
      index,
      roleKey: step.roleKey,
      kind: step.kind,
      labelEn: step.labelEn,
      labelTh: step.labelTh,
      scriptEn: step.scriptEn,
      scriptTh: step.scriptTh,
      actorIds: [...step.actorIds],
      actorNames: step.actorIds.map((id) => nameOf(id) ?? 'Unknown'),
      legalTargets: [...step.legalTargets],
      legalTargetNames: step.legalTargets
        .map((id) => nameOf(id))
        .filter((name): name is string => Boolean(name)),
      status: step.status,
      noteOnly: step.noteOnly,
      pickCount: step.meta?.pickCount ?? 1,
      identify: Boolean(step.meta?.identify),
      packDouble: Boolean(step.meta?.packDouble),
      alphaCanConvert: Boolean(step.meta?.alphaCanConvert),
      packBlocked: Boolean(step.meta?.packBlocked),
      submittedCount: step.actorIds.filter((id) => Boolean(night.actions[id])).length,
      actorCount: step.actorIds.length,
      actions: reviewed ? [] : actions,
    };
  });
  const current = currentStep(night);
  const reviewed = state.phase === 'DAWN_REVIEW';
  return {
    steps,
    currentIndex: night.currentIndex,
    currentStepId: current?.id ?? null,
    packTargets: [...night.packTargets],
    packTargetNames: night.packTargets
      .map((id) => nameOf(id))
      .filter((name): name is string => Boolean(name)),
    resolved: night.resolved
      ? reviewed
        ? { ...night.resolved, attacks: [], saved: [], changes: [], notes: [], inspected: [] }
        : { ...night.resolved, inspected: [] }
      : null,
    confirmed: Boolean(night.confirmed),
  };
}

function buildModeratorDay(state: GameState, now: number): ModeratorDayView | null {
  const day = state.day;
  if (!day) return null;
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
  const { voterIds, needed } = endDayTally(state);
  return {
    endVote: { votes: voterIds.length, needed, names: voterIds.map((id) => playerMap.get(id)?.name ?? 'Unknown') },
    timerEndsAt: day.timerEndsAt,
    remainingMs: remainingForDay(day, now),
    timerTotalMs: timerTotalForDay(state, day),
    paused: day.paused,
    nomination: buildModeratorNomination(state, now),
    nominationDeadline: day.nominationDeadline ?? null,
    voteDeadline: day.voteDeadline,
    doubleElimination: day.doubleElimination,
    banishedPlayerId: day.banishedPlayerId,
    banishedPlayerName: day.banishedPlayerId
      ? playerMap.get(day.banishedPlayerId)?.name ?? null
      : null,
    silencedPlayerId: day.silencedPlayerId,
    silencedPlayerName: day.silencedPlayerId
      ? playerMap.get(day.silencedPlayerId)?.name ?? null
      : null,
    lastVoteResult: day.lastVoteResult,
  };
}

function reconnectRequestViews(
  requests: ReconnectRequestRecord[],
): Array<{ id: string; name: string; language: Language; createdAt: number }> {
  return requests.map((request) => ({
    id: request.id,
    name: request.name,
    language: request.language,
    createdAt: request.createdAt,
  }));
}

const SPECTATOR_STALE_MS = 15 * 1000;

function spectatorViews(spectators: SpectatorRecord[], now = Date.now()): ModeratorView['spectators'] {
  return spectators.map((entry) => ({
    id: entry.id,
    name: entry.name,
    connected: now - entry.lastSeenAt < SPECTATOR_STALE_MS,
    access: entry.roleAccess,
  }));
}

export function buildLobbyModeratorView(
  room: RoomRecord,
  players: PlayerRecord[],
  requests: ReconnectRequestRecord[],
  spectators: SpectatorRecord[] = [],
): ModeratorView {
  const ordered = [...players].sort((a, b) => a.seatNo - b.seatNo);
  return {
    role: 'moderator',
    roomCode: room.code,
    phase: 'LOBBY',
    round: 0,
    status: room.status,
    settings: { revealOnDeath: room.revealOnDeath, amuletOn: room.amuletOn, timers: room.timers },
    awards: [],
    players: ordered.map((player) => ({
      id: player.id,
      name: player.name,
      seatNo: player.seatNo,
      connected: player.connected,
      avatar: player.avatar,
      voiceMuted: player.voiceMuted,
      language: player.language,
      alive: true,
      ready: false,
      role: null,
      roleNameEn: null,
      roleNameTh: null,
      isBanished: false,
      isSilenced: false,
    })),
    reconnectRequests: reconnectRequestViews(requests),
    spectators: spectatorViews(spectators),
    voteOut: null,
    dayDeaths: [],
    history: [],
    roleCounts: {},
    amulet: null,
    lovers: null,
    cultMemberIds: [],
    pendingVampireKill: null,
    pendingHunterShot: null,
    dawn: null,
    night: null,
    day: null,
    winner: null,
    winners: [],
    winnerPlayerIds: [],
    endedReason: null,
    endedReasonEn: null,
    endedReasonTh: null,
    log: [],
    canUndo: false,
  };
}

export function buildModeratorView(
  room: RoomRecord,
  state: GameState,
  records: PlayerRecord[],
  requests: ReconnectRequestRecord[],
  canUndo: boolean,
  now: number = Date.now(),
  history: SnapshotSummary[] = [],
  spectators: SpectatorRecord[] = [],
): ModeratorView {
  const recordMap = new Map(records.map((record) => [record.id, record]));
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
  const ordered = seatOrder(state);
  const nameOf = (id: string | null | undefined): string => {
    if (!id) return 'Unknown';
    return playerMap.get(id)?.name ?? 'Unknown';
  };
  const amulet = state.amulet
    ? {
        holderId: state.amulet.holderId,
        holderName: nameOf(state.amulet.holderId),
        previousHolders: [...state.amulet.previousHolders],
        destroyed: state.amulet.destroyed,
        attacked: state.amulet.attacked,
      }
    : null;
  const pendingVampireKill = state.pendingVampireKill
    ? {
        targetId: state.pendingVampireKill.targetId,
        targetName: nameOf(state.pendingVampireKill.targetId),
      }
    : null;
  const pendingHunterShot = state.pendingHunterShot
    ? {
        hunterId: state.pendingHunterShot.hunterId,
        hunterName: nameOf(state.pendingHunterShot.hunterId),
      }
    : null;
  return {
    role: 'moderator',
    roomCode: room.code,
    phase: state.phase,
    round: state.round,
    status: room.status,
    // After a game the room's timers are the ones the next game will use.
    settings: { ...state.settings, timers: state.phase === 'ENDED' ? room.timers : state.settings.timers },
    awards: gameAwards(state),
    players: ordered.map((player) => {
      const record = recordMap.get(player.id);
      const names = roleDisplay(player.role);
      return {
        id: player.id,
        name: player.name,
        seatNo: player.seatNo,
        connected: record?.connected ?? player.connected,
        avatar: record?.avatar ?? null,
        voiceMuted: record?.voiceMuted ?? false,
        lastSeenAt: record?.lastSeenAt,
        language: record?.language ?? player.language,
        alive: player.alive,
        ready: player.ready,
        role: player.role,
        roleNameEn: names.en,
        roleNameTh: names.th,
        isBanished: isBanished(state, player),
        isSilenced: isSilenced(state, player),
      };
    }),
    reconnectRequests: reconnectRequestViews(requests),
    spectators: spectatorViews(spectators, now),
    voteOut: buildVoteOut(state, true),
    dayDeaths: buildDayDeaths(state, true),
    history: history.map((entry) => ({ ...entry, at: entry.createdAt })),
    roleCounts: { ...state.roleCounts },
    amulet,
    lovers: state.lovers ? [state.lovers[0], state.lovers[1]] : null,
    cultMemberIds: [...state.cultMembers],
    pendingVampireKill,
    pendingHunterShot,
    dawn: buildDawnSummary(state),
    night: buildModeratorNight(state),
    day: buildModeratorDay(state, now),
    winner: state.winner,
    winners: [...state.winners],
    winnerPlayerIds: winningPlayerIds(state),
    endedReason: state.endedReason,
    endedReasonEn: state.endedReason,
    endedReasonTh: state.endedReasonTh,
    log: state.log.map((entry) => ({
      id: entry.id,
      at: entry.at,
      type: entry.type,
      detail: { ...entry.detail },
    })),
    canUndo,
  };
}

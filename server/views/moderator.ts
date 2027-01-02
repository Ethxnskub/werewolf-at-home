import { awayUntil } from '../away.js';
import type { ModeratorDayView, ModeratorNightActionView, ModeratorNightView, ModeratorView } from '../../shared/views.js';
import { gameAwards } from '../game/awards.js';
import { endDayTally } from '../game/engine.js';
import { awakeIn, canVoteToday, choicesOf, currentStep, isAutomatic, isBanished, isSilenced, playerById, seatOrder, tallyOf, targetsIn, voteWeight } from '../game/helpers.js';
import type { GameState, NightAction } from '../game/types.js';
import { winningPlayerIds } from '../game/win.js';
import type { PlayerRecord, ReconnectRequestRecord, RoomRecord, SnapshotSummary, SpectatorRecord } from '../store.js';
import {
  buildDawnSummary,
  buildDayBasics,
  buildDayDeaths,
  buildEndVote,
  buildHunterShot,
  buildLetter,
  buildLog,
  buildNightProgress,
  buildPlayerList,
  buildVoteOut,
  nameLookup,
  roleNames,
} from './common.js';

const SPECTATOR_STALE_MS = 15 * 1000;

function buildNight(state: GameState): ModeratorNightView | null {
  const { night } = state;
  if (!night) return null;
  const nameOf = nameLookup(state);
  const known = (ids: string[]) => ids.filter((id) => playerById(state, id)).map(nameOf);
  // The dawn summary says enough. Listing who did what would only tempt the moderator to tell.
  const reviewing = state.phase === 'DAWN_REVIEW';
  const describe = (action: NightAction): ModeratorNightActionView => {
    const { actorId, choice, text, targetId = null, targetIds = [] } = action;
    return {
      actorId,
      actorName: nameOf(actorId),
      targetId,
      targetIds: [...targetIds],
      targetName: known(targetIds.length > 0 || !targetId ? targetIds : [targetId]).join(', ') || null,
      ...(choice !== undefined && { choice }),
      ...(text !== undefined && { text }),
    };
  };
  return {
    steps: night.steps.map((step, index) => {
      const actions = choicesOf(night, step);
      const awake = awakeIn(state, step);
      const targets = targetsIn(state, step);
      return {
        id: step.id,
        index,
        roleKey: step.roleKey,
        kind: step.kind,
        labelEn: step.labelEn,
        labelTh: step.labelTh,
        scriptEn: step.scriptEn,
        scriptTh: step.scriptTh,
        actorIds: awake,
        actorNames: awake.map(nameOf),
        legalTargets: targets,
        legalTargetNames: known(targets),
        status: step.status,
        noteOnly: step.noteOnly,
        pickCount: step.meta?.pickCount ?? 1,
        identify: Boolean(step.meta?.identify),
        packDouble: Boolean(step.meta?.packDouble),
        alphaCanConvert: Boolean(step.meta?.alphaCanConvert),
        packBlocked: Boolean(step.meta?.packBlocked),
        submittedCount: awake.filter((id) => actions.some(({ actorId }) => actorId === id)).length,
        actorCount: awake.length,
        actions: reviewing ? [] : actions.map(describe),
      };
    }),
    currentIndex: night.currentIndex,
    currentStepId: currentStep(night)?.id ?? null,
    packTargets: [...night.packTargets],
    packTargetNames: known(night.packTargets),
    resolved: night.resolved
      ? { ...night.resolved, ...(reviewing && { attacks: [], saved: [], changes: [], notes: [] }), inspected: [] }
      : null,
    confirmed: Boolean(night.confirmed),
  };
}

function buildDay(state: GameState, now: number): ModeratorDayView | null {
  const { day } = state;
  if (!day) return null;
  const nameOf = nameLookup(state);
  const { nomination, banishedPlayerId, silencedPlayerId } = day;
  return {
    ...buildDayBasics(state, day, now),
    endVote: { ...buildEndVote(state), names: endDayTally(state).voterIds.map(nameOf) },
    nomination: nomination && {
      id: nomination.id,
      nomineeId: nomination.nomineeId,
      nomineeName: nameOf(nomination.nomineeId),
      nominatorId: nomination.nominatorId,
      nominatorName: nameOf(nomination.nominatorId),
      seconderId: nomination.seconderId ?? null,
      seconderName: nomination.seconderId ? nameOf(nomination.seconderId) : null,
      status: nomination.status,
      votes: { ...nomination.votes },
      tally: tallyOf(state, nomination, voteWeight),
      voteWeights: { ...nomination.voteWeights },
      result: nomination.result ?? null,
      eligibleVoters: seatOrder(state)
        .filter((player) => canVoteToday(state, player))
        .map((player) => ({
          id: player.id,
          name: player.name,
          hasVoted: Boolean(nomination.votes[player.id]),
          voteWeight: voteWeight(player),
        })),
    },
    nominationDeadline: day.nominationDeadline ?? null,
    banishedPlayerId,
    banishedPlayerName: playerById(state, banishedPlayerId)?.name ?? null,
    silencedPlayerId,
    silencedPlayerName: playerById(state, silencedPlayerId)?.name ?? null,
  };
}

/** Who is waiting at the door, before and during a game. */
function buildVisitors(requests: ReconnectRequestRecord[], spectators: SpectatorRecord[], now: number) {
  return {
    reconnectRequests: requests.map(({ id, name, language, createdAt }) => ({ id, name, language, createdAt })),
    spectators: spectators.map(({ id, name, username, roleAccess, lastSeenAt }) => ({
      id,
      name,
      username,
      connected: now - lastSeenAt < SPECTATOR_STALE_MS,
      access: roleAccess,
    })),
  };
}

export function buildLobbyModeratorView(
  room: RoomRecord,
  players: PlayerRecord[],
  requests: ReconnectRequestRecord[],
  spectators: SpectatorRecord[] = [],
  now = Date.now(),
): ModeratorView {
  return {
    role: 'moderator',
    roomCode: room.code,
    phase: 'LOBBY',
    round: 0,
    status: room.status,
    settings: { revealOnDeath: room.revealOnDeath, amuletOn: room.amuletOn, auto: room.auto, timers: room.timers },
    awards: [],
    players: [...players]
      .sort((a, b) => a.seatNo - b.seatNo)
      .map((record) => ({
        id: record.id,
        name: record.name,
        username: record.username,
        seatNo: record.seatNo,
        connected: record.connected,
        avatar: record.avatar,
        voiceMuted: record.voiceMuted,
        awayUntil: awayUntil(record, room),
        language: record.language,
        alive: true,
        ready: false,
        role: null,
        roleNameEn: null,
        roleNameTh: null,
        isBanished: false,
        isSilenced: false,
      })),
    ...buildVisitors(requests, spectators, now),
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
  now = Date.now(),
  history: SnapshotSummary[] = [],
  spectators: SpectatorRecord[] = [],
): ModeratorView {
  const nameOf = nameLookup(state);
  const { amulet, pendingVampireKill: marked, pendingHunterShot: shot } = state;
  const view: ModeratorView = {
    role: 'moderator',
    roomCode: room.code,
    phase: state.phase,
    round: state.round,
    status: room.status,
    // After a game the room's timers are the ones the next game will use.
    settings: { ...state.settings, timers: state.phase === 'ENDED' ? room.timers : state.settings.timers },
    awards: gameAwards(state),
    players: seatOrder(state).map((player) => {
      const { id, name, username, seatNo, alive, ready, role, originalRole } = player;
      const record = records.find((entry) => entry.id === id);
      const { roleNameEn, roleNameTh } = roleNames(role);
      return {
        id,
        name,
        username,
        seatNo,
        connected: record?.connected ?? (player.connected && !player.left),
        left: player.left ?? false,
        avatar: record?.avatar ?? null,
        voiceMuted: record?.voiceMuted ?? false,
        lastSeenAt: record?.lastSeenAt,
        awayUntil: record ? awayUntil(record, room) : null,
        asleep: Boolean(record && !record.connected && record.page === 'hidden'),
        language: record?.language ?? player.language,
        alive,
        ready,
        role,
        roleNameEn,
        roleNameTh,
        dealtKey: originalRole,
        isBanished: isBanished(state, player),
        isSilenced: isSilenced(state, player),
      };
    }),
    ...buildVisitors(requests, spectators, now),
    voteOut: buildVoteOut(state, true),
    dayDeaths: buildDayDeaths(state, true),
    history: history.map((entry) => ({ ...entry, at: entry.createdAt })),
    roleCounts: { ...state.roleCounts },
    amulet: amulet && { ...amulet, holderName: nameOf(amulet.holderId) },
    lovers: state.lovers,
    cultMemberIds: [...state.cultMembers],
    pendingVampireKill: marked && { targetId: marked.targetId, targetName: nameOf(marked.targetId) },
    pendingHunterShot: shot && { hunterId: shot.hunterId, hunterName: nameOf(shot.hunterId) },
    dawn: buildDawnSummary(state),
    night: buildNight(state),
    day: buildDay(state, now),
    winner: state.winner,
    winners: [...state.winners],
    winnerPlayerIds: winningPlayerIds(state),
    endedReason: state.endedReason,
    endedReasonEn: state.endedReason,
    endedReasonTh: state.endedReasonTh,
    log: buildLog(state),
    canUndo,
  };
  return isAutomatic(state) ? withoutSecrets(view, room, state, records) : view;
}

/** What the console shows a moderator who may be playing: nothing that the other players do not know. */
function withoutSecrets(view: ModeratorView, room: RoomRecord, state: GameState, records: PlayerRecord[]): ModeratorView {
  const known = new Map(buildPlayerList(room, state, records, false).map((entry) => [entry.id, entry]));
  const shot = buildHunterShot(state, false);
  const nomination = view.day?.nomination;
  return {
    ...view,
    players: view.players.map(({ dealtKey: _dealt, ...player }) => {
      const { roleKey = null, roleNameEn = null, roleNameTh = null } = known.get(player.id) ?? {};
      return { ...player, role: roleKey, roleNameEn, roleNameTh };
    }),
    awards: [],
    voteOut: buildVoteOut(state, false),
    dayDeaths: buildDayDeaths(state, false),
    history: [],
    canUndo: false,
    amulet: null,
    lovers: null,
    cultMemberIds: [],
    pendingVampireKill: null,
    pendingHunterShot: shot && { hunterId: '', hunterName: shot.hunterName ?? '' },
    night: null,
    progress: buildNightProgress(state),
    letter: buildLetter(state),
    day: view.day && {
      ...view.day,
      endVote: { ...view.day.endVote, names: [] },
      nomination: nomination
        ? {
            ...nomination,
            votes: {},
            voteWeights: {},
            // Who has voted is no secret, and how it stands is one until the end.
            tally: nomination.result ? nomination.tally : { live: 0, die: 0, total: nomination.tally.total },
            eligibleVoters: nomination.eligibleVoters.map((voter) => ({ ...voter, voteWeight: 1 })),
          }
        : null,
    },
    log: [],
  };
}

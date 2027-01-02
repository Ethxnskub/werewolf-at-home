import { roleDefinition } from '../../shared/roles.js';
import type {
  PackMemberView,
  NightWaitView,
  PlayerAllyView,
  PlayerDayView,
  PlayerNightPromptView,
  PlayerNightResultView,
  PlayerPendingHunterView,
  PlayerSelfView,
  PlayerTargetView,
  PlayerView,
} from '../../shared/views.js';
import {
  awakeIn,
  canSpeakToday,
  canVoteToday,
  choiceOf,
  currentStep,
  isBanished,
  isSilenced,
  isVampire,
  isWolf,
  playerById,
  seatOrder,
  targetsIn,
  tallyOf,
  voteWeight,
} from '../game/helpers.js';
import type { GamePlayer, GameState, NightStep } from '../game/types.js';
import { outAccess } from '../chat.js';
import type { PlayerRecord, RoomRecord } from '../store.js';
import { canSacrifice, nominateAfter } from '../game/day.js';
import { endDayTally, shotDeadline, turnDeadline } from '../game/engine.js';
import {
  apparentRole,
  buildDawnSummary,
  buildDayBasics,
  buildDayDeaths,
  buildEndVote,
  buildGameOver,
  buildLobbyPlayers,
  buildHunterShot,
  buildLetter,
  buildGameRoles,
  buildPlayerList,
  buildVoteOut,
  nameLookup,
  roleNames,
} from './common.js';

/**
 * Players who are out follow the rest of the game like the moderator does. Not yet
 * for the Ghost, who still writes to the living, or for a Hunter about to shoot.
 */
function knowsAllRoles(state: GameState, self: GamePlayer): boolean {
  return outAccess(state, self.id) === 'open';
}

/** Whom this role knows from the first night on. */
function buildAllies(state: GameState, self: GamePlayer): PlayerAllyView[] {
  const isAlly = (role: string): boolean => {
    if (isWolf(self.role) || self.role === 'minion') return isWolf(role);
    if (isVampire(self.role)) return isVampire(role);
    return self.role === 'mason' && role === 'mason';
  };
  return seatOrder(state)
    .filter((player) => player.id !== self.id && isAlly(player.role))
    .map(({ id, name, username, role }) => ({ id, name, username, ...roleNames(role) }));
}

const asTarget = ({ id, name, seatNo }: GamePlayer): PlayerTargetView => ({ id, name, seatNo });

/** Whom each of the pack wants tonight. Only for those who are awake in its turn. */
function buildPack(state: GameState, step: NightStep): PackMemberView[] {
  const nameOf = nameLookup(state);
  return awakeIn(state, step).map((id) => {
    const action = choiceOf(state.night!, step, id);
    const targets = (action?.targetIds ?? []).map((targetId) => ({ id: targetId, name: nameOf(targetId) }));
    return {
      id,
      name: nameOf(id),
      choice: !action ? null : action.choice === 'convert' ? 'convert' : targets.length > 0 ? 'hunt' : 'skip',
      targets,
    };
  });
}

/** The step that is open now, as the player who is called sees it, or the one others wait for. */
function buildNight(state: GameState, self: GamePlayer): { nightPrompt: PlayerNightPromptView | null; nightWait: NightWaitView | null } {
  const { night } = state;
  const step = state.phase === 'NIGHT' ? currentStep(night) : null;
  if (!night || !step) return { nightPrompt: null, nightWait: null };
  const { kind, labelEn, labelTh, scriptEn, scriptTh } = step;
  const text = { labelEn, labelTh, scriptEn, scriptTh };
  const called = awakeIn(state, step).includes(self.id);
  if (!called) return { nightPrompt: null, nightWait: text };

  const { flags } = self;
  const players = (ids: string[]) => ids.flatMap((id) => playerById(state, id) ?? []);
  const action = choiceOf(night, step, self.id);
  const hunting = kind === 'pack' && !step.meta?.identify;
  const [healUsed, killUsed] =
    kind === 'witch'
      ? [flags.witchHealUsed, flags.witchKillUsed]
      : kind === 'magician'
        ? [flags.magicianHealUsed, flags.magicianKillUsed]
        : [true, true];
  return {
    nightWait: null,
    nightPrompt: {
      ...text,
      stepId: step.id,
      kind,
      legalTargets: players(targetsIn(state, step)).map(asTarget),
      pickCount: step.meta?.pickCount ?? 1,
      identify: Boolean(step.meta?.identify),
      packDouble: Boolean(step.meta?.packDouble),
      alphaCanConvert: Boolean(step.meta?.alphaCanConvert) && self.role === 'alpha_wolf',
      packBlocked: Boolean(step.meta?.packBlocked),
      optional: step.optional,
      submitted: Boolean(action),
      submittedChoice: action?.choice ?? null,
      // Only whoever can save the victims learns who they are.
      packTargets: kind === 'witch' || kind === 'magician' ? players(night.packTargets).map(({ id }) => ({ id, name: nameLookup(state)(id) })) : [],
      pack: hunting ? buildPack(state, step) : [],
      packAgreed: hunting && step.status === 'done',
      canHeal: !healUsed,
      canKill: !killUsed,
      deadline: turnDeadline(state),
    },
  };
}

function buildNightResult(state: GameState, self: GamePlayer): PlayerNightResultView | null {
  const resolved = state.night?.resolved;
  const live = state.night?.privateResults?.[self.id];
  const inspected = resolved ? resolved.inspected.filter((entry) => entry.actorId === self.id) : live ? [live] : [];
  if (inspected.length === 0) return null;
  const nameOf = nameLookup(state);
  return {
    round: state.round,
    live: !resolved,
    inspected: inspected.map(({ targetId, resultEn, resultTh, tone }) => ({
      targetId,
      // Two players are compared as one target, "id,id".
      targetName: targetId.split(',').map(nameOf).join(' & '),
      resultEn,
      resultTh,
      tone,
    })),
  };
}

function buildDay(state: GameState, self: GamePlayer, now: number): PlayerDayView | null {
  const { day, phase } = state;
  if (!day) return null;
  const { nomination } = day;
  const person = (id: string) => {
    const { name = 'Unknown', username } = playerById(state, id) ?? {};
    return { id, name, username };
  };
  const canSpeak = canSpeakToday(state, self);
  const canVote = canVoteToday(state, self);
  const waiting = Boolean(state.pendingHunterShot);
  const tally = nomination && tallyOf(state, nomination);
  const voting = phase === 'VOTING' && nomination?.status === 'voting' && canVote && !waiting;
  return {
    ...buildDayBasics(state, day, now),
    endVote: {
      ...buildEndVote(state),
      mine: endDayTally(state).voterIds.includes(self.id),
      open: phase === 'DAY' && !nomination && canVote && !waiting,
    },
    sacrifice: canSacrifice(state, self) && voting ? { offered: nomination.martyrId === self.id } : null,
    canSpeak,
    canVote,
    canNominate: phase === 'DAY' && canSpeak && !nomination && !waiting,
    nominateAfter: nominateAfter(day, self.id, now),
    canSecond:
      phase === 'DAY' &&
      !waiting &&
      canVote &&
      nomination?.status === 'nominated' &&
      self.id !== nomination.nominatorId &&
      self.id !== nomination.nomineeId,
    canVoteLive: voting && self.role !== 'idiot',
    canVoteDie: voting && self.role !== 'pacifist',
    silenced: isSilenced(state, self),
    banished: isBanished(state, self),
    nomination: nomination && {
      id: nomination.id,
      nominee: person(nomination.nomineeId),
      nominator: person(nomination.nominatorId),
      seconder: nomination.seconderId ? person(nomination.seconderId) : null,
      status: nomination.status,
      myVote: nomination.votes[self.id] ?? null,
      votesCast: tally!.live + tally!.die,
      eligibleCount: tally!.total,
      myWeight: voteWeight(self),
    },
    nominationDeadline: day.nominationDeadline ?? null,
  };
}

function buildOwnShot(state: GameState, self: GamePlayer): PlayerPendingHunterView | null {
  const pending = state.pendingHunterShot;
  const shot = buildHunterShot(state, false);
  return (
    pending &&
    shot && {
      ...shot,
      canShoot: pending.hunterId === self.id,
      deadline: shotDeadline(state),
      legalTargets: seatOrder(state)
        .filter((player) => player.alive && player.id !== pending.hunterId)
        .map(asTarget),
    }
  );
}

function buildSelf(state: GameState, self: GamePlayer, roleKey: string): PlayerSelfView {
  const role = roleDefinition(roleKey);
  const { id, name, username, seatNo, alive, ready } = self;
  return {
    id,
    name,
    username,
    seatNo,
    alive,
    ready,
    ...roleNames(roleKey),
    team: role?.team ?? null,
    descriptionEn: role?.descriptionEn ?? null,
    descriptionTh: role?.descriptionTh ?? null,
    isSilenced: isSilenced(state, self),
    isBanished: isBanished(state, self),
    voteWeight: voteWeight(self),
  };
}

export function buildLobbyPlayerView(room: RoomRecord, self: PlayerRecord, records: PlayerRecord[]): PlayerView {
  const { id, name, seatNo } = self;
  return {
    role: 'player',
    roomCode: room.code,
    phase: 'LOBBY',
    round: 0,
    settings: { revealOnDeath: room.revealOnDeath, amuletOn: room.amuletOn, auto: room.auto },
    gameRoles: [],
    you: {
      id,
      name,
      seatNo,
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
    players: buildLobbyPlayers(room, records),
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
  now = Date.now(),
): PlayerView | null {
  const self = playerById(state, playerId);
  if (!self) return null;
  const seesAllRoles = knowsAllRoles(state, self);
  return {
    role: 'player',
    roomCode: room.code,
    phase: state.phase,
    round: state.round,
    settings: { ...state.settings },
    gameRoles: buildGameRoles(state.roleCounts),
    you: buildSelf(state, self, seesAllRoles ? self.role : apparentRole(self)),
    players: buildPlayerList(room, state, records, seesAllRoles),
    allies: buildAllies(state, self),
    dawn: buildDawnSummary(state),
    ...buildNight(state, self),
    letter: buildLetter(state),
    nightResult: buildNightResult(state, self),
    day: buildDay(state, self, now),
    pendingHunterShot: buildOwnShot(state, self),
    voteOut: buildVoteOut(state, seesAllRoles),
    dayDeaths: buildDayDeaths(state, seesAllRoles),
    game: buildGameOver(state),
    nudgedAt: records.find((record) => record.id === playerId)?.nudgedAt ?? 0,
    message: null,
  };
}

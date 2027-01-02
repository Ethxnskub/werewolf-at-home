import { roleDefinition } from '../../shared/roles.js';
import type { RoleAccess, SpectatorView } from '../../shared/views.js';
import { currentStep, tallyOf } from '../game/helpers.js';
import type { GameState } from '../game/types.js';
import type { PlayerRecord, RoomRecord } from '../store.js';
import {
  buildLobbyPlayers,
  buildDawnSummary,
  buildDayBasics,
  buildDayDeaths,
  buildEndVote,
  buildGameOver,
  buildHunterShot,
  buildPlayerList,
  buildVoteOut,
  nameLookup,
} from './common.js';

function buildNight({ phase, night }: GameState): SpectatorView['night'] {
  if (phase !== 'NIGHT' || !night) return null;
  // Steps that are not about one role, like the pack's, are only called "Night".
  const role = roleDefinition(currentStep(night)?.kind ?? '');
  return {
    stepIndex: night.currentIndex,
    stepCount: night.steps.length,
    labelEn: role?.en ?? 'Night',
    labelTh: role?.th ?? 'คืน',
  };
}

function buildDay(state: GameState, now: number): SpectatorView['day'] {
  const { day } = state;
  if (!day) return null;
  const nameOf = nameLookup(state);
  const { nomination } = day;
  const tally = nomination && tallyOf(state, nomination);
  return {
    ...buildDayBasics(state, day, now),
    endVote: buildEndVote(state),
    nomination: nomination && {
      id: nomination.id,
      nomineeId: nomination.nomineeId,
      nomineeName: nameOf(nomination.nomineeId),
      nominatorId: nomination.nominatorId,
      nominatorName: nameOf(nomination.nominatorId),
      seconderId: nomination.seconderId ?? null,
      seconderName: nomination.seconderId ? nameOf(nomination.seconderId) : null,
      status: nomination.status,
      live: tally!.live,
      die: tally!.die,
      totalVotes: tally!.live + tally!.die,
      eligibleCount: tally!.total,
      result: nomination.result ?? null,
    },
  };
}

/**
 * An approved spectator sees every role, like the moderator. Until then they see
 * what players see, because they could be a player on a second device.
 */
export function buildSpectatorView(
  room: RoomRecord,
  state: GameState,
  records: PlayerRecord[],
  roleAccess: RoleAccess,
  now = Date.now(),
): SpectatorView {
  const seesAllRoles = roleAccess === 'approved';
  return {
    role: 'spectator',
    roleAccess,
    roomCode: room.code,
    phase: state.phase,
    round: state.round,
    settings: { ...state.settings },
    players: buildPlayerList(state, records, seesAllRoles),
    dawn: buildDawnSummary(state),
    night: buildNight(state),
    day: buildDay(state, now),
    pendingHunterShot: buildHunterShot(state, seesAllRoles),
    voteOut: buildVoteOut(state, seesAllRoles),
    dayDeaths: buildDayDeaths(state, seesAllRoles),
    game: buildGameOver(state),
  };
}

/** Between two games, when the moderator has gone back to the lobby. */
export function buildLobbySpectatorView(room: RoomRecord, records: PlayerRecord[], roleAccess: RoleAccess): SpectatorView {
  return {
    role: 'spectator',
    roleAccess,
    roomCode: room.code,
    phase: 'LOBBY',
    round: 0,
    settings: { revealOnDeath: room.revealOnDeath, amuletOn: room.amuletOn },
    players: buildLobbyPlayers(records),
    dawn: null,
    night: null,
    day: null,
    pendingHunterShot: null,
    voteOut: null,
    dayDeaths: [],
    game: null,
  };
}

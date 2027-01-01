import { roleDefinition } from '../../shared/roles.js';
import type { RoleAccess, SpectatorView } from '../../shared/views.js';
import { currentStep, voterCount } from '../game/helpers.js';
import type { GameState } from '../game/types.js';
import type { PlayerRecord, RoomRecord } from '../store.js';
import {
  buildDawnSummary,
  buildDayBasics,
  buildDayDeaths,
  buildEndVote,
  buildGameOver,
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
  const votes = Object.values(nomination?.votes ?? {});
  return {
    ...buildDayBasics(state, day, now),
    endVote: buildEndVote(state),
    nomination: nomination && {
      id: nomination.id,
      nomineeName: nameOf(nomination.nomineeId),
      nominatorName: nameOf(nomination.nominatorId),
      seconderName: nomination.seconderId ? nameOf(nomination.seconderId) : null,
      status: nomination.status,
      live: votes.filter((choice) => choice === 'live').length,
      die: votes.filter((choice) => choice === 'die').length,
      totalVotes: votes.length,
      eligibleCount: voterCount(state),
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
    voteOut: buildVoteOut(state, seesAllRoles),
    dayDeaths: buildDayDeaths(state, seesAllRoles),
    game: buildGameOver(state),
  };
}

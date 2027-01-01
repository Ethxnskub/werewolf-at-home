import { roleDefinition } from '../../shared/roles.js';
import type { PlayerListEntryView, RoleAccess, SpectatorView } from '../../shared/views.js';
import { voterCount, seatOrder } from '../game/helpers.js';
import { endDayTally } from '../game/engine.js';
import type { GameState } from '../game/types.js';
import type { PlayerRecord, RoomRecord } from '../store.js';
import {
  buildDawnSummary,
  buildDayDeaths,
  buildVoteOut,
  remainingForDay,
  publicPlayer,
  roleDisplay,
  timerTotalForDay,
} from './common.js';
import { buildGameOver } from './player.js';

/**
 * An approved spectator sees every role, like the moderator. Until then they see
 * what players see, because they could be a player on a second device.
 */
export function buildSpectatorView(
  room: RoomRecord,
  state: GameState,
  records: PlayerRecord[],
  roleAccess: RoleAccess,
  now: number = Date.now(),
): SpectatorView {
  const recordMap = new Map(records.map((record) => [record.id, record]));
  const seesAllRoles = roleAccess === 'approved';
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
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
    if (seesAllRoles) {
      const names = roleDisplay(player.role);
      return { ...entry, roleKey: player.role, roleNameEn: names.en, roleNameTh: names.th };
    }
    const publicReveal = state.phase === 'ENDED' || (state.settings.revealOnDeath && !player.alive);
    return { ...entry, ...publicPlayer(player, publicReveal) };
  });
  const day = state.day;
  const endVote = endDayTally(state);
  const nightStep =
    state.night && state.night.currentIndex < state.night.steps.length
      ? state.night.steps[state.night.currentIndex]
      : null;
  const label = nightStep ? roleDefinition(nightStep.roleKey) : null;
  return {
    role: 'spectator',
    roleAccess,
    roomCode: room.code,
    phase: state.phase,
    round: state.round,
    settings: { ...state.settings },
    players,
    dawn: buildDawnSummary(state),
    night:
      state.phase === 'NIGHT' && state.night
        ? {
            stepIndex: state.night.currentIndex,
            stepCount: state.night.steps.length,
            labelEn: label ? label.en : 'Night',
            labelTh: label ? label.th : 'คืน',
          }
        : null,
    day: day
      ? {
          endVote: { votes: endVote.voterIds.length, needed: endVote.needed },
          timerEndsAt: day.timerEndsAt,
          remainingMs: remainingForDay(day, now),
          timerTotalMs: timerTotalForDay(state, day),
          paused: day.paused,
          nomination: day.nomination
            ? {
                id: day.nomination.id,
                nomineeName: playerMap.get(day.nomination.nomineeId)?.name ?? 'Unknown',
                nominatorName: playerMap.get(day.nomination.nominatorId)?.name ?? 'Unknown',
                seconderName: day.nomination.seconderId
                  ? playerMap.get(day.nomination.seconderId)?.name ?? 'Unknown'
                  : null,
                status: day.nomination.status,
                live: Object.values(day.nomination.votes).filter((choice) => choice === 'live').length,
                die: Object.values(day.nomination.votes).filter((choice) => choice === 'die').length,
                totalVotes: Object.keys(day.nomination.votes).length,
                eligibleCount: voterCount(state),
                result: day.nomination.result ?? null,
              }
            : null,
          voteDeadline: day.voteDeadline,
          lastVoteResult: day.lastVoteResult,
          doubleElimination: day.doubleElimination,
        }
      : null,
    voteOut: buildVoteOut(state, seesAllRoles),
    dayDeaths: buildDayDeaths(state, seesAllRoles),
    game: buildGameOver(state),
  };
}

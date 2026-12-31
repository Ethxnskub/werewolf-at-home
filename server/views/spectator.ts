import { roleDefinition } from '../../shared/roles.js';
import type { PlayerListEntryView, SpectatorView } from '../../shared/views.js';
import { canVoteToday, seatOrder } from '../game/helpers.js';
import type { GameState } from '../game/types.js';
import type { PlayerRecord, RoomRecord } from '../store.js';
import {
  buildDawnSummary,
  buildVoteOut,
  remainingForDay,
  roleDisplay,
  timerTotalForDay,
} from './common.js';
import { buildGameOver } from './player.js';

/** Spectators are out of the game, so they see every role, like the moderator. */
export function buildSpectatorView(
  room: RoomRecord,
  state: GameState,
  records: PlayerRecord[],
  now: number = Date.now(),
): SpectatorView {
  const recordMap = new Map(records.map((record) => [record.id, record]));
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
  const players: PlayerListEntryView[] = seatOrder(state).map((player) => {
    const record = recordMap.get(player.id);
    const names = roleDisplay(player.role);
    return {
      id: player.id,
      name: player.name,
      seatNo: player.seatNo,
      connected: record?.connected ?? player.connected,
      alive: player.alive,
      roleKey: player.role,
      roleNameEn: names.en,
      roleNameTh: names.th,
    };
  });
  const day = state.day;
  const nightStep =
    state.night && state.night.currentIndex < state.night.steps.length
      ? state.night.steps[state.night.currentIndex]
      : null;
  const label = nightStep ? roleDefinition(nightStep.roleKey) : null;
  return {
    role: 'spectator',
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
          timerEndsAt: day.timerEndsAt,
          remainingMs: remainingForDay(day, now),
          timerTotalMs: timerTotalForDay(state, day),
          paused: day.paused,
          nomination: day.nomination
            ? {
                nomineeName: playerMap.get(day.nomination.nomineeId)?.name ?? 'Unknown',
                nominatorName: playerMap.get(day.nomination.nominatorId)?.name ?? 'Unknown',
                seconderName: day.nomination.seconderId
                  ? playerMap.get(day.nomination.seconderId)?.name ?? 'Unknown'
                  : null,
                status: day.nomination.status,
                live: Object.values(day.nomination.votes).filter((choice) => choice === 'live').length,
                die: Object.values(day.nomination.votes).filter((choice) => choice === 'die').length,
                totalVotes: Object.keys(day.nomination.votes).length,
                eligibleCount: state.players.filter((player) => canVoteToday(state, player)).length,
                result: day.nomination.result ?? null,
              }
            : null,
          voteDeadline: day.voteDeadline,
          lastVoteResult: day.lastVoteResult,
          doubleElimination: day.doubleElimination,
        }
      : null,
    voteOut: buildVoteOut(state, true),
    game: buildGameOver(state),
  };
}

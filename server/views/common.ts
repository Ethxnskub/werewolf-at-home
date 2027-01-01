import { roleDefinition } from '../../shared/roles.js';
import type { DawnPlayerView, DawnSummaryView, DayDeathView, PlayerRoleEntry, VoteOutView } from '../../shared/views.js';
import { timerMs } from '../../shared/timers.js';
import type { GamePlayer, GameState } from '../game/types.js';

export function roleDisplay(roleKey: string): { en: string; th: string } {
  const def = roleDefinition(roleKey);
  return { en: def?.en ?? roleKey, th: def?.th ?? roleKey };
}

export function buildGameRoles(counts: Record<string, number>): PlayerRoleEntry[] {
  const rank = (team: string, key: string): number => {
    if (team === 'wolf') return 0;
    if (team === 'vampire') return 1;
    if (team === 'solo') return 2;
    return key === 'villager' ? 4 : 3;
  };
  const entries = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([key, count]) => {
      const def = roleDefinition(key);
      if (!def) return null;
      return {
        key,
        en: def.en,
        th: def.th,
        team: def.team,
        descriptionEn: def.descriptionEn,
        descriptionTh: def.descriptionTh,
        count
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
    .sort((a, b) => rank(a.team, a.key) - rank(b.team, b.key));
  return entries.map((entry) => ({
    en: entry.en,
    th: entry.th,
    team: entry.team,
    descriptionEn: entry.descriptionEn,
    descriptionTh: entry.descriptionTh,
    count: entry.count
  }));
}

export function remainingForDay(day: NonNullable<GameState['day']>, now: number): number {
  if (day.paused) return day.remainingMs;
  if (day.timerEndsAt !== null) return Math.max(0, day.timerEndsAt - now);
  return day.remainingMs;
}

export function timerTotalForDay(state: GameState, day: NonNullable<GameState['day']>): number {
  return timerMs(state.settings, state.phase === 'VOTING' && day.voteDeadline !== null ? 'vote' : 'day');
}

export function publicPlayer(player: GamePlayer, withRole: boolean): DawnPlayerView {
  const view: DawnPlayerView = { id: player.id, name: player.name, seatNo: player.seatNo };
  if (withRole) {
    let roleKey = player.role;
    if (player.role === 'drunk' && !player.flags.drunkRevealed) roleKey = 'villager';
    const names = roleDisplay(roleKey);
    view.roleKey = roleKey;
    view.roleNameEn = names.en;
    view.roleNameTh = names.th;
  }
  return view;
}

/** From the day it happened until the following night ends. */
function isRecent(state: GameState, round: number): boolean {
  return state.round === round || (state.phase === 'NIGHT' && state.round === round + 1);
}

function revealer(state: GameState, seesAllRoles: boolean) {
  const withRole = seesAllRoles || state.phase === 'ENDED' || state.settings.revealOnDeath;
  return (ids: string[]): DawnPlayerView[] =>
    ids
      .map((id) => state.players.find((player) => player.id === id))
      // Someone who was revived or kicked since is no longer announced.
      .filter((player): player is GamePlayer => Boolean(player && !player.alive))
      .map((player) => publicPlayer(player, withRole));
}

/** Stays once the game is over, because a vote may have ended it. */
export function buildVoteOut(state: GameState, seesAllRoles: boolean): VoteOutView | null {
  const out = state.lastVoteOut;
  if (!out || !(state.phase === 'ENDED' || isRecent(state, out.round))) return null;
  const reveal = revealer(state, seesAllRoles);
  const [player] = reveal([out.playerId]);
  if (!player) return null;
  return {
    id: out.id,
    at: out.at ?? 0,
    round: out.round,
    player,
    savedName: state.players.find((entry) => entry.id === out.savedId)?.name ?? null,
    alsoDied: reveal(out.alsoDied),
    live: out.live,
    die: out.die,
  };
}

/** Everyone killed in daylight, by the Hunter for example. Votes are announced by `buildVoteOut`. */
export function buildDayDeaths(state: GameState, seesAllRoles: boolean): DayDeathView[] {
  const reveal = revealer(state, seesAllRoles);
  return (state.dayDeaths ?? [])
    .filter((death) => isRecent(state, death.round))
    .flatMap((death) => {
      const [player] = reveal([death.playerId]);
      if (!player) return [];
      const [by] = death.byId ? reveal([death.byId]) : [];
      return {
        id: death.id,
        at: death.at,
        round: death.round,
        cause: death.cause,
        player,
        // Naming the Hunter gives a role away, so it follows the same rule.
        byName: by?.roleKey ? by.name : null,
        alsoDied: reveal(death.alsoDied),
      };
    });
}

export function buildDawnSummary(state: GameState): DawnSummaryView | null {
  if (state.phase !== 'DAWN_REVIEW' || !state.night?.resolved) return null;
  const resolved = state.night.resolved;
  const deathIds = new Set(resolved.deaths);
  const revealOnDeath = state.settings.revealOnDeath;
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
  const bySeat = (a: GamePlayer, b: GamePlayer) => a.seatNo - b.seatNo;
  const deaths = [...deathIds]
    .map((id) => playerMap.get(id))
    .filter((player): player is GamePlayer => Boolean(player))
    .sort(bySeat)
    .map((player) => publicPlayer(player, revealOnDeath));
  const effectTargets = (flag: 'silencedRound' | 'banishedRound'): DawnPlayerView[] =>
    state.players
      .filter((player) => player.alive && !deathIds.has(player.id) && player.flags[flag] === state.round)
      .sort(bySeat)
      .map((player) => publicPlayer(player, false));
  const doubleElimination = state.night.steps.some((step) => {
    if (step.kind !== 'troublemaker') return false;
    return step.actorIds.some((id) => state.night?.actions[id]?.choice === 'use');
  });
  return {
    deaths,
    silenced: effectTargets('silencedRound'),
    sentAway: effectTargets('banishedRound'),
    doubleElimination,
  };
}

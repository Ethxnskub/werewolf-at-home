import { roleDefinition } from '../../shared/roles.js';
import type { DawnPlayerView, DawnSummaryView, PlayerRoleEntry } from '../../shared/views.js';
import { DAY_DURATION_MS, VOTE_DURATION_MS } from '../game/engine.js';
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
  if (state.phase === 'VOTING' && day.voteDeadline !== null) return VOTE_DURATION_MS;
  return DAY_DURATION_MS;
}

export function buildDawnSummary(state: GameState): DawnSummaryView | null {
  if (state.phase !== 'DAWN_REVIEW' || !state.night?.resolved) return null;
  const resolved = state.night.resolved;
  const deathIds = new Set(resolved.deaths);
  const revealOnDeath = state.settings.revealOnDeath;
  const playerMap = new Map(state.players.map((player) => [player.id, player]));
  const entry = (player: GamePlayer, withRole: boolean): DawnPlayerView => {
    const view: DawnPlayerView = { id: player.id, name: player.name, seatNo: player.seatNo };
    if (withRole && revealOnDeath) {
      let roleKey = player.role;
      if (player.role === 'drunk' && !player.flags.drunkRevealed) roleKey = 'villager';
      const names = roleDisplay(roleKey);
      view.roleKey = roleKey;
      view.roleNameEn = names.en;
      view.roleNameTh = names.th;
    }
    return view;
  };
  const bySeat = (a: GamePlayer, b: GamePlayer) => a.seatNo - b.seatNo;
  const deaths = [...deathIds]
    .map((id) => playerMap.get(id))
    .filter((player): player is GamePlayer => Boolean(player))
    .sort(bySeat)
    .map((player) => entry(player, true));
  const effectTargets = (flag: 'silencedRound' | 'banishedRound'): DawnPlayerView[] =>
    state.players
      .filter((player) => player.alive && !deathIds.has(player.id) && player.flags[flag] === state.round)
      .sort(bySeat)
      .map((player) => entry(player, false));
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

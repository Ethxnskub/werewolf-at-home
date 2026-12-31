import { roleDefinition } from '../../shared/roles.js';
import type { DawnPlayerView, DawnSummaryView, PlayerRoleEntry, VoteOutView } from '../../shared/views.js';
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

function publicPlayer(player: GamePlayer, withRole: boolean): DawnPlayerView {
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

/** Visible from the vote until the following night ends, or once the game is over. */
export function buildVoteOut(state: GameState, viewer: 'moderator' | 'public'): VoteOutView | null {
  const out = state.lastVoteOut;
  if (!out) return null;
  const current =
    state.phase === 'ENDED' ||
    state.round === out.round ||
    (state.phase === 'NIGHT' && state.round === out.round + 1);
  if (!current) return null;
  const withRole = viewer === 'moderator' || state.phase === 'ENDED' || state.settings.revealOnDeath;
  const find = (id: string | null) => state.players.find((player) => player.id === id);
  // Someone who was revived or kicked since is no longer voted out.
  const player = find(out.playerId);
  if (!player || player.alive) return null;
  return {
    id: out.id,
    round: out.round,
    player: publicPlayer(player, withRole),
    savedName: find(out.savedId)?.name ?? null,
    alsoDied: out.alsoDied
      .map(find)
      .filter((entry): entry is GamePlayer => Boolean(entry && !entry.alive))
      .map((entry) => publicPlayer(entry, withRole)),
    live: out.live,
    die: out.die,
  };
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

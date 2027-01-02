import { awayUntil } from '../away.js';
import { fullName } from '../../shared/accounts.js';
import { roleDefinition } from '../../shared/roles.js';
import { timerMs } from '../../shared/timers.js';
import type {
  DawnPlayerView,
  DawnSummaryView,
  DayDeathView,
  EndDayVoteView,
  HunterShotView,
  LogEntry,
  NightProgressView,
  PlayerGameOverView,
  PlayerListEntryView,
  PlayerRoleEntry,
  VoteOutView,
  VoteResultView,
} from '../../shared/views.js';
import { gameAwards } from '../game/awards.js';
import { endDayTally } from '../game/engine.js';
import { choicesOf, currentStep, isAutomatic, playerById, seatOrder } from '../game/helpers.js';
import type { DayState, GamePlayer, GameState } from '../game/types.js';
import { winningPlayerIds } from '../game/win.js';
import type { PlayerRecord, RoomRecord } from '../store.js';

// The pieces that players, watchers and the moderator are all shown.

interface RoleNames {
  roleKey: string;
  roleNameEn: string;
  roleNameTh: string;
}

export function roleNames(roleKey: string): RoleNames {
  const role = roleDefinition(roleKey);
  return { roleKey, roleNameEn: role?.en ?? roleKey, roleNameTh: role?.th ?? roleKey };
}

/** The role others may see. The Drunk passes for a Villager, also to themself, until they sober up. */
export function apparentRole({ role, flags }: GamePlayer): string {
  return role === 'drunk' && !flags.drunkRevealed ? 'villager' : role;
}

/** Looks up names, as "Nick (username)". Someone who left the room since has none. */
export function nameLookup(state: GameState): (id: string | null | undefined) => string {
  return (id) => fullName(playerById(state, id) ?? { name: 'Unknown' });
}

/** Everyone with a seat, before there is a game. */
export function buildLobbyPlayers(room: RoomRecord, records: PlayerRecord[]): PlayerListEntryView[] {
  return [...records]
    .sort((a, b) => a.seatNo - b.seatNo)
    .map((record) => {
      const { id, name, username, seatNo, connected, avatar } = record;
      return { id, name, username, seatNo, connected, avatar, awayUntil: awayUntil(record, room), alive: true };
    });
}

export function publicPlayer(player: GamePlayer, withRole: boolean): DawnPlayerView {
  const { id, name, username, seatNo } = player;
  return { id, name, username, seatNo, ...(withRole && roleNames(apparentRole(player))) };
}

/** Everyone in their seats, with the roles this viewer may know. */
export function buildPlayerList(room: RoomRecord, state: GameState, records: PlayerRecord[], seesAllRoles: boolean): PlayerListEntryView[] {
  return seatOrder(state).map((player) => {
    const { id, name, seatNo, alive, username } = player;
    const record = records.find((entry) => entry.id === id);
    const isPublic = state.phase === 'ENDED' || (state.settings.revealOnDeath && !alive);
    return {
      id,
      name,
      username,
      seatNo,
      connected: record?.connected ?? (player.connected && !player.left),
      avatar: record?.avatar ?? null,
      awayUntil: record ? awayUntil(record, room) : null,
      alive,
      ...(seesAllRoles ? roleNames(player.role) : isPublic && roleNames(apparentRole(player))),
    };
  });
}

/** The roles in this game: wolves first, plain Villagers last. */
export function buildGameRoles(counts: Record<string, number>): PlayerRoleEntry[] {
  const teams = ['wolf', 'vampire', 'solo', 'village'];
  const rank = ({ team, key }: { team: string; key: string }) => (key === 'villager' ? teams.length : teams.indexOf(team));
  return Object.entries(counts)
    .flatMap(([key, count]) => {
      const role = roleDefinition(key);
      return role && count > 0 ? { ...role, count } : [];
    })
    .sort((a, b) => rank(a) - rank(b))
    .map(({ en, th, team, descriptionEn, descriptionTh, count }) => ({ en, th, team, descriptionEn, descriptionTh, count }));
}

export interface DayBasics {
  timerEndsAt: number | null;
  remainingMs: number;
  timerTotalMs: number;
  paused: boolean;
  voteDeadline: number | null;
  doubleElimination: boolean;
  lastVoteResult: VoteResultView | null;
}

export function buildDayBasics(state: GameState, day: DayState, now: number): DayBasics {
  const { remainingMs, doubleElimination, lastVoteResult } = day;
  const shot = state.pendingHunterShot;
  // Every clock stands still until the Hunter has fired, and then gets this time back.
  const paused = day.paused || Boolean(shot);
  const voteDeadline = shot ? null : day.voteDeadline;
  return {
    timerEndsAt: shot ? null : day.timerEndsAt,
    remainingMs: day.paused || day.timerEndsAt === null ? remainingMs : Math.max(0, day.timerEndsAt - (shot?.at ?? now)),
    timerTotalMs: timerMs(state.settings, state.phase === 'VOTING' && voteDeadline !== null ? 'vote' : 'day'),
    paused,
    voteDeadline,
    doubleElimination,
    lastVoteResult,
  };
}

export function buildEndVote(state: GameState): EndDayVoteView {
  const { voterIds, needed } = endDayTally(state);
  return { votes: voterIds.length, needed };
}

/** From the day it happened until the following night ends. */
function isRecent(state: GameState, round: number): boolean {
  return state.round === round || (state.phase === 'NIGHT' && state.round === round + 1);
}

function revealer(state: GameState, seesAllRoles: boolean) {
  const withRole = seesAllRoles || state.phase === 'ENDED' || state.settings.revealOnDeath;
  return (ids: string[]): DawnPlayerView[] =>
    ids.flatMap((id) => {
      const player = playerById(state, id);
      // Someone who was revived or kicked since is no longer announced.
      return player && !player.alive ? publicPlayer(player, withRole) : [];
    });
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
    savedName: out.savedId && playerById(state, out.savedId) ? nameLookup(state)(out.savedId) : null,
    alsoDied: reveal(out.alsoDied),
    live: out.live,
    die: out.die,
  };
}

/** The Hunter's name gives their role away, so it follows the same rule as the roles of the dead. */
export function buildHunterShot(state: GameState, seesAllRoles: boolean): HunterShotView | null {
  const shot = state.pendingHunterShot;
  const named = seesAllRoles || state.settings.revealOnDeath;
  return shot && { hunterName: named && playerById(state, shot.hunterId) ? nameLookup(state)(shot.hunterId) : null };
}

/** Everyone killed in daylight, by the Hunter for example. Votes are announced by `buildVoteOut`. */
export function buildDayDeaths(state: GameState, seesAllRoles: boolean): DayDeathView[] {
  const reveal = revealer(state, seesAllRoles);
  return (state.dayDeaths ?? []).flatMap(({ id, at, round, cause, playerId, byId, alsoDied }) => {
    const [player] = isRecent(state, round) ? reveal([playerId]) : [];
    if (!player) return [];
    const [by] = byId ? reveal([byId]) : [];
    // Naming the Hunter gives a role away, so it follows the same rule.
    return { id, at, round, cause, player, byName: by?.roleKey ? fullName(by) : null, alsoDied: reveal(alsoDied) };
  });
}

export function buildDawnSummary(state: GameState): DawnSummaryView | null {
  const resolved = state.night?.resolved;
  if (state.phase !== 'DAWN_REVIEW' || !state.night || !resolved) return null;
  const { night } = state;
  const seats = seatOrder(state);
  const dies = ({ id }: GamePlayer) => resolved.deaths.includes(id);
  const affected = (flag: 'silencedRound' | 'banishedRound') =>
    seats
      .filter((player) => player.alive && !dies(player) && player.flags[flag] === state.round)
      .map((player) => publicPlayer(player, false));
  return {
    deaths: seats.filter(dies).map((player) => publicPlayer(player, state.settings.revealOnDeath)),
    silenced: affected('silencedRound'),
    sentAway: affected('banishedRound'),
    doubleElimination: night.steps.some((step) => step.kind === 'troublemaker' && choicesOf(night, step).some(({ choice }) => choice === 'use')),
  };
}

/** Steps that are not about one role, like the pack's, are only called "Night". */
export function buildNightProgress({ phase, night }: GameState): NightProgressView | null {
  if (phase !== 'NIGHT' || !night) return null;
  const role = roleDefinition(currentStep(night)?.kind ?? '');
  return {
    stepIndex: night.currentIndex,
    stepCount: night.steps.length,
    labelEn: role?.en ?? 'Night',
    labelTh: role?.th ?? 'คืน',
  };
}

/** The moderator reads the Ghost's letter out. Without one it is shown, from dawn until the next night. */
export function buildLetter(state: GameState): string | null {
  const step = state.night?.steps.find(({ kind }) => kind === 'ghost');
  if (!step || !isAutomatic(state) || state.phase === 'NIGHT' || state.phase === 'DEALING') return null;
  return choicesOf(state.night!, step)[0]?.text || null;
}

export function buildLog(state: GameState): LogEntry[] {
  return state.log.map(({ id, at, type, detail }) => ({ id, at, type, detail: { ...detail } }));
}

export function buildGameOver(state: GameState): PlayerGameOverView | null {
  if (state.phase !== 'ENDED') return null;
  return {
    winner: state.winner,
    winners: [...state.winners],
    winnerPlayerIds: winningPlayerIds(state),
    endedReasonEn: state.endedReason,
    endedReasonTh: state.endedReasonTh,
    awards: gameAwards(state),
    allRoles: seatOrder(state).map(({ id, name, username, seatNo, alive, role, originalRole }) => ({
      id,
      name,
      username,
      seatNo,
      alive,
      ...roleNames(role),
      dealtKey: originalRole,
    })),
    log: buildLog(state),
  };
}

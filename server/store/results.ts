import type { AccountProfile, AccountRecord } from '../../shared/accounts.js';
import { roleDefinition } from '../../shared/roles.js';
import { all, run } from '../db.js';
import type { PastGame, PlayerStats, StatsView } from '../../shared/views.js';
import { gameAwards } from '../game/awards.js';
import { isWolf } from '../game/helpers.js';
import { winningPlayerIds } from '../game/win.js';
import type { GameState } from '../game/types.js';
import { accountsOn } from '../mail.js';
import { listUsernames } from './accounts.js';
import type { Statement } from './common.js';

const LISTED_GAMES = 50;

/** As it is kept. The account says who it was whatever they were called that night. */
type StoredGame = Omit<PastGame, 'id' | 'endedAt' | 'players'> & {
  /** `dealt` is the card they were given, kept when they ended the game as something else. */
  players: Array<Omit<PastGame['players'][number], 'username'> & { accountId?: string; dealt?: string }>;
};
type RatedGame = StoredGame & Pick<PastGame, 'id' | 'endedAt'>;

/**
 * Keeps the outcome of a finished game after its room is gone. Written together
 * with the game itself, so an undone ending also takes its result back.
 */
export function resultStatement(state: GameState): Statement {
  if (state.phase !== 'ENDED') return { sql: 'DELETE FROM game_results WHERE id = ?', args: [state.id] };
  const winners = new Set(winningPlayerIds(state));
  const nameOf = new Map(state.players.map((player) => [player.id, player.name]));
  const game: StoredGame = {
    winner: state.winner,
    rounds: state.round,
    players: [...state.players]
      .sort((a, b) => a.seatNo - b.seatNo)
      .map((player) => ({
        name: player.name,
        ...(player.accountId && { accountId: player.accountId }),
        roleKey: player.role,
        ...(player.originalRole !== player.role && { dealt: player.originalRole }),
        won: winners.has(player.id),
        survived: player.alive,
      })),
    awards: gameAwards(state).map(({ key, playerIds }) => ({ key, names: playerIds.map((id) => nameOf.get(id) ?? '') })),
  };
  return {
    // The first write stands: removing someone from the room later does not rewrite history.
    sql: 'INSERT OR IGNORE INTO game_results (id, ended_at, data_json) VALUES (?, ?, ?)',
    args: [state.id, Date.now(), JSON.stringify(game)],
  };
}

/**
 * Wins and games by person. With accounts that is the account, and a game that someone
 * played without one counts for nobody. Without them the same name on another night is
 * the same person. `usernames` is null where there are no accounts.
 */
export function buildStats(games: RatedGame[], usernames: ReadonlyMap<string, string> | null): StatsView {
  const people = new Map<string, PlayerStats & { roles: Map<string, number> }>();
  const personFor = ({ name, accountId }: RatedGame['players'][number]) => {
    const username = (accountId && usernames?.get(accountId)) || null;
    if (usernames && !username) return undefined;
    const key = username ? accountId! : name.trim().toLowerCase();
    let person = people.get(key);
    if (!person) {
      person = { name: name.trim(), username, games: 0, wins: 0, survived: 0, awards: 0, topRole: null, roles: new Map() };
      people.set(key, person);
    }
    return person;
  };
  const newestFirst = [...games].sort((a, b) => b.endedAt - a.endedAt);
  for (const game of newestFirst) {
    for (const player of game.players) {
      const person = personFor(player);
      if (!person) continue;
      person.games += 1;
      if (player.won) person.wins += 1;
      if (player.survived) person.survived += 1;
      person.awards += game.awards.filter(({ names }) => names.includes(player.name)).length;
      person.roles.set(player.roleKey, (person.roles.get(player.roleKey) ?? 0) + 1);
    }
  }
  const leaderboard = [...people.values()].map(({ roles, ...person }) => ({
    ...person,
    topRole: [...roles].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
  }));
  leaderboard.sort((a, b) => b.wins - a.wins || a.games - b.games || a.name.localeCompare(b.name));
  const shown = newestFirst.slice(0, LISTED_GAMES).map((game) => ({
    ...game,
    players: game.players.map(({ accountId, dealt: _dealt, ...player }) => ({ ...player, username: (accountId && usernames?.get(accountId)) || null })),
  }));
  return { totalGames: newestFirst.length, byAccount: usernames !== null, leaderboard, games: shown };
}

async function listResults(): Promise<RatedGame[]> {
  const rows = await all<{ id: string; ended_at: number; data_json: string }>(
    "SELECT id, ended_at, data_json FROM game_results WHERE data_json != ''",
  );
  return rows.map((row) => ({ id: row.id, endedAt: Number(row.ended_at), ...(JSON.parse(row.data_json) as StoredGame) }));
}

export async function loadStats(): Promise<StatsView> {
  const [games, usernames] = await Promise.all([listResults(), accountsOn() ? listUsernames() : null]);
  return buildStats(games, usernames);
}

/** The account if there is one, and otherwise the name they play under. */
const personKey = ({ name, accountId }: { name: string; accountId?: string | null }) =>
  accountId ? `account:${accountId}` : `name:${name.trim().toLowerCase()}`;

/** How many finished games each player has gone without a werewolf card, by player id. */
export function countWolfWaits(
  games: RatedGame[],
  players: Array<{ id: string; name: string; accountId?: string | null }>,
): Map<string, number> {
  const waits = new Map<string, number>();
  for (const game of [...games].sort((a, b) => a.endedAt - b.endedAt)) {
    for (const player of game.players) {
      const key = personKey(player);
      waits.set(key, isWolf(player.dealt ?? player.roleKey) ? 0 : (waits.get(key) ?? 0) + 1);
    }
  }
  return new Map(players.map((player) => [player.id, waits.get(personKey(player)) ?? 0]));
}

export async function loadWolfWaits(players: Parameters<typeof countWolfWaits>[1]): Promise<Map<string, number>> {
  return countWolfWaits(await listResults(), players);
}

/** How one account plays. Null until it has finished a game. */
export function buildProfile(games: RatedGame[], accountId: string): AccountProfile | null {
  const sides: AccountProfile['sides'] = { village: { games: 0, wins: 0 }, wolf: { games: 0, wins: 0 }, solo: { games: 0, wins: 0 } };
  const roles = new Map<string, number>();
  let streak = 0;
  let bestStreak = 0;
  for (const game of [...games].sort((a, b) => a.endedAt - b.endedAt)) {
    const played = game.players.find((player) => player.accountId === accountId);
    if (!played) continue;
    const team = roleDefinition(played.roleKey)?.team;
    const side = sides[team === 'village' || team === 'wolf' ? team : 'solo'];
    side.games += 1;
    if (played.won) side.wins += 1;
    streak = played.won ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
    const card = played.dealt ?? played.roleKey;
    roles.set(card, (roles.get(card) ?? 0) + 1);
  }
  const [top] = [...roles].sort(([, a], [, b]) => b - a);
  return top ? { sides, topRole: { roleKey: top[0], games: top[1] }, streak, bestStreak } : null;
}

export async function loadAccountRecord({ id, username }: { id: string; username: string }): Promise<AccountRecord> {
  const [games, usernames] = await Promise.all([listResults(), listUsernames()]);
  const { leaderboard } = buildStats(games, usernames);
  const at = leaderboard.findIndex((person) => person.username === username);
  const own = leaderboard[at];
  return { games: own?.games ?? 0, wins: own?.wins ?? 0, rank: at + 1, people: leaderboard.length, profile: buildProfile(games, id) };
}

/** Erases the names and roles. The empty row stops the same game from being recorded again. */
export async function removeResult(id: string): Promise<boolean> {
  return (await run("UPDATE game_results SET data_json = '' WHERE id = ? AND data_json != ''", id)) > 0;
}

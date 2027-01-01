import { all, run } from '../db.js';
import type { PastGame, PlayerStats, StatsView } from '../../shared/views.js';
import { gameAwards } from '../game/awards.js';
import { winningPlayerIds } from '../game/win.js';
import type { GameState } from '../game/types.js';
import { accountsOn } from '../mail.js';
import { listUsernames } from './accounts.js';
import type { Statement } from './common.js';

const LISTED_GAMES = 50;

/** As it is kept. The account says who it was whatever they were called that night. */
type StoredGame = Omit<PastGame, 'id' | 'endedAt' | 'players'> & {
  players: Array<Omit<PastGame['players'][number], 'username'> & { accountId?: string }>;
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
    players: game.players.map(({ accountId, ...player }) => ({ ...player, username: (accountId && usernames?.get(accountId)) || null })),
  }));
  return { totalGames: newestFirst.length, byAccount: usernames !== null, leaderboard, games: shown };
}

export async function loadStats(): Promise<StatsView> {
  const [rows, usernames] = await Promise.all([
    all<{ id: string; ended_at: number; data_json: string }>("SELECT id, ended_at, data_json FROM game_results WHERE data_json != ''"),
    accountsOn() ? listUsernames() : null,
  ]);
  return buildStats(
    rows.map((row) => ({ id: row.id, endedAt: Number(row.ended_at), ...(JSON.parse(row.data_json) as StoredGame) })),
    usernames,
  );
}

/** Erases the names and roles. The empty row stops the same game from being recorded again. */
export async function removeResult(id: string): Promise<boolean> {
  return (await run("UPDATE game_results SET data_json = '' WHERE id = ? AND data_json != ''", id)) > 0;
}

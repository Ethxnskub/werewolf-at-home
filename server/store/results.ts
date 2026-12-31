import { all, run } from '../db.js';
import type { PastGame, PlayerStats, StatsView } from '../../shared/views.js';
import { gameAwards } from '../game/awards.js';
import { winningPlayerIds } from '../game/helpers.js';
import type { GameState } from '../game/types.js';
import type { Statement } from './common.js';

const LISTED_GAMES = 50;

/**
 * Keeps the outcome of a finished game after its room is gone. Written together
 * with the game itself, so an undone ending also takes its result back.
 */
export function resultStatement(state: GameState): Statement {
  if (state.phase !== 'ENDED') return { sql: 'DELETE FROM game_results WHERE id = ?', args: [state.id] };
  const winners = new Set(winningPlayerIds(state));
  const nameOf = new Map(state.players.map((player) => [player.id, player.name]));
  const game: Omit<PastGame, 'id' | 'endedAt'> = {
    winner: state.winner,
    rounds: state.round,
    players: [...state.players]
      .sort((a, b) => a.seatNo - b.seatNo)
      .map((player) => ({
        name: player.name,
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

/** Players have no accounts, so the same name on another night is the same person. */
export function buildStats(games: PastGame[]): StatsView {
  const people = new Map<string, PlayerStats & { roles: Map<string, number> }>();
  const personFor = (name: string) => {
    const key = name.trim().toLowerCase();
    let person = people.get(key);
    if (!person) {
      person = { name: name.trim(), games: 0, wins: 0, survived: 0, awards: 0, topRole: null, roles: new Map() };
      people.set(key, person);
    }
    return person;
  };
  const newestFirst = [...games].sort((a, b) => b.endedAt - a.endedAt);
  for (const game of newestFirst) {
    for (const player of game.players) {
      const person = personFor(player.name);
      person.games += 1;
      if (player.won) person.wins += 1;
      if (player.survived) person.survived += 1;
      person.roles.set(player.roleKey, (person.roles.get(player.roleKey) ?? 0) + 1);
    }
    for (const award of game.awards) for (const name of award.names) personFor(name).awards += 1;
  }
  const leaderboard = [...people.values()].map(({ roles, ...person }) => ({
    ...person,
    topRole: [...roles].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
  }));
  leaderboard.sort((a, b) => b.wins - a.wins || a.games - b.games || a.name.localeCompare(b.name));
  return { totalGames: newestFirst.length, leaderboard, games: newestFirst.slice(0, LISTED_GAMES) };
}

export async function loadStats(): Promise<StatsView> {
  const rows = await all<{ id: string; ended_at: number; data_json: string }>(
    "SELECT id, ended_at, data_json FROM game_results WHERE data_json != ''",
  );
  return buildStats(
    rows.map((row) => ({
      id: row.id,
      endedAt: Number(row.ended_at),
      ...(JSON.parse(row.data_json) as Omit<PastGame, 'id' | 'endedAt'>),
    })),
  );
}

/** Erases the names and roles. The empty row stops the same game from being recorded again. */
export async function removeResult(id: string): Promise<boolean> {
  return (await run("UPDATE game_results SET data_json = '' WHERE id = ? AND data_json != ''", id)) > 0;
}

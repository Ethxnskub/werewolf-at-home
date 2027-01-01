import { all, batch, get, run } from '../db.js';
import { roleDefinition } from '../../shared/roles.js';
import type { GameState } from '../game/types.js';
import { clearAvatars } from './avatars.js';
import { clearGhostMessages } from './ghostChat.js';
import { resultStatement } from './results.js';
import type { GameRow, SnapshotRow, SnapshotSummary, Statement } from './common.js';

/** Someone else saved the game after this copy was loaded. Load it again and retry. */
export class StaleGameError extends Error {
  constructor() {
    super('The game changed at the same moment. Please try again.');
    this.name = 'StaleGameError';
  }
}

// Every action loads the whole game, changes it and writes it all back. Two
// players acting together would erase each other's change, so a save only goes
// through if the stored version is still the one this copy was loaded from.
const loadedVersions = new WeakMap<GameState, number>();
const stagedSnapshots = new WeakMap<GameState, Statement>();
/** Log entries that are in the database already, so a long game does not write them all again. */
const savedLog = new WeakMap<GameState, Set<string>>();

/** Aborts the whole batch when `condition` is false, by breaking a NOT NULL rule. */
function assertStatement(condition: string, args: Statement['args']): Statement {
  return {
    sql: `INSERT INTO assignments (game_id, player_id, role_key, team, alive)
       SELECT '', NULL, '', '', 0 WHERE NOT (${condition})`,
    args,
  };
}

function assertVersion(gameId: string, version: number): Statement {
  return assertStatement('COALESCE((SELECT version FROM games WHERE id = ?), -1) = ?', [gameId, version]);
}

async function guardedBatch(statements: Statement[]): ReturnType<typeof batch> {
  try {
    return await batch(statements);
  } catch (error) {
    if (error instanceof Error && error.message.includes('assignments.player_id')) throw new StaleGameError();
    throw error;
  }
}

/** Lets a restored copy replace the live game it was restored over. */
export function replaceLoadedGame(live: GameState, replacement: GameState): void {
  const version = loadedVersions.get(live);
  if (version !== undefined) loadedVersions.set(replacement, version);
}

/**
 * Remembers the state as it is now. It is written by the next `saveGameState`
 * of the same object, so a rejected or retried action leaves no history entry.
 */
export function stageSnapshot(state: GameState): void {
  stagedSnapshots.set(state, snapshotStatement(state, ''));
}

/**
 * Stores a freshly dealt game. Fails with `StaleGameError` if another request
 * already started one: from the lobby, or after `previous` when playing again.
 * `alongside` is written in the same transaction.
 */
export async function saveNewGame(
  state: GameState,
  previous?: GameState,
  alongside: Statement[] = [],
): Promise<void> {
  const guards: Statement[] = previous
    ? [
        assertVersion(previous.id, loadedVersions.get(previous) ?? 0),
        { sql: 'UPDATE games SET version = version + 1 WHERE id = ?', args: [previous.id] },
      ]
    : [assertStatement("COALESCE((SELECT status FROM rooms WHERE id = ?), '') = 'LOBBY'", [state.roomId])];
  guards.push({ sql: "UPDATE rooms SET status = 'PLAYING' WHERE id = ?", args: [state.roomId] });
  await writeGame(state, [...guards, ...alongside, clearGhostMessages(state.roomId)]);
}

/** Copies that were not loaded from the store have no version and always win. */
export async function saveGameState(state: GameState): Promise<void> {
  const version = loadedVersions.get(state);
  await writeGame(state, version === undefined ? [] : [assertVersion(state.id, version)]);
}

async function writeGame(state: GameState, guards: Statement[]): Promise<void> {
  const createdAt = Number.isFinite(state.createdAt) ? state.createdAt : Date.now();
  const updatedAt = Number.isFinite(state.updatedAt) ? state.updatedAt : Date.now();
  const now = Date.now();
  const stateJson = JSON.stringify(state);

  const statements: Statement[] = [
    ...guards,
    {
      sql: `INSERT INTO games (id, room_id, phase, round, winner, state_json, created_at, updated_at, version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
       ON CONFLICT(id) DO UPDATE SET
         room_id = excluded.room_id,
         phase = excluded.phase,
         round = excluded.round,
         winner = excluded.winner,
         state_json = excluded.state_json,
         updated_at = excluded.updated_at,
         version = games.version + 1
       RETURNING version`,
      args: [
        state.id,
        state.roomId,
        state.phase,
        state.round,
        state.winner ?? null,
        stateJson,
        createdAt,
        updatedAt,
      ],
    },
    { sql: 'DELETE FROM assignments WHERE game_id = ?', args: [state.id] },
  ];

  if (state.players.length > 0) {
    statements.push({
      sql: `INSERT INTO assignments (game_id, player_id, role_key, team, alive, flags_json)
       VALUES ${state.players.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')}`,
      args: state.players.flatMap((player) => [
        state.id,
        player.id,
        player.role,
        roleDefinition(player.role)?.team ?? 'village',
        player.alive ? 1 : 0,
        JSON.stringify(player.flags ?? {}),
      ]),
    });
  }

  const log = state.log ?? [];
  const alreadySaved = savedLog.get(state);
  for (const entry of log) {
    if (alreadySaved?.has(entry.id)) continue;
    statements.push({
      sql: 'INSERT OR IGNORE INTO log_entries (id, game_id, time, type, detail_json) VALUES (?, ?, ?, ?, ?)',
      args: [entry.id, state.id, entry.at, entry.type, JSON.stringify(entry.detail ?? {})],
    });
  }

  statements.push(resultStatement(state));

  if (state.night) {
    statements.push({
      sql: 'DELETE FROM actions WHERE game_id = ? AND round = ?',
      args: [state.id, state.round],
    });
    for (const [stepId, action] of Object.entries(state.night.actions ?? {})) {
      if (!action) continue;
      statements.push({
        sql: `INSERT OR REPLACE INTO actions (id, game_id, round, actor_id, type, target_id, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          `${state.id}:${state.round}:${stepId}`,
          state.id,
          state.round,
          action.actorId,
          action.kind,
          action.targetId ?? null,
          JSON.stringify(action),
          now,
        ],
      });
    }
  }

  const snapshot = stagedSnapshots.get(state);
  if (snapshot) statements.push(snapshot);

  const results = await guardedBatch(statements);
  stagedSnapshots.delete(state);
  loadedVersions.set(state, Number(results[guards.length]?.rows[0]?.version));
  savedLog.set(state, new Set(log.map((entry) => entry.id)));
}

export async function loadGameForRoom(roomId: string): Promise<GameState | undefined> {
  const row = await get<GameRow>(
    'SELECT state_json, version FROM games WHERE room_id = ? ORDER BY updated_at DESC, created_at DESC, rowid DESC LIMIT 1',
    roomId,
  );
  return readGameRow(row);
}

/** Remembers which version was read, so a later save notices if someone else saved first. */
export function readGameRow(row: GameRow | undefined): GameState | undefined {
  if (!row) return undefined;
  try {
    const state = JSON.parse(row.state_json) as GameState;
    loadedVersions.set(state, Number(row.version));
    savedLog.set(state, new Set((state.log ?? []).map((entry) => entry.id)));
    return state;
  } catch {
    return undefined;
  }
}

export async function listActiveGameStates(): Promise<Array<{ roomId: string; state: GameState }>> {
  const rows = await all<{ room_id: string; state_json: string }>(
    'SELECT room_id, state_json FROM games',
  );
  const active: Array<{ roomId: string; state: GameState }> = [];
  for (const row of rows) {
    try {
      const state = JSON.parse(row.state_json) as GameState;
      if (
        state.phase === 'NIGHT' ||
        state.phase === 'DAWN_REVIEW' ||
        state.phase === 'DAY' ||
        state.phase === 'VOTING'
      ) {
        active.push({ roomId: row.room_id, state });
      }
    } catch {
      // Ignore corrupt snapshots.
    }
  }
  return active;
}

function snapshotStatement(state: GameState, label: string): Statement {
  return {
    sql: `INSERT INTO game_snapshots (game_id, seq, round, phase, label, state_json, created_at)
       SELECT ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ?, ?, ? FROM game_snapshots WHERE game_id = ?`,
    args: [state.id, state.round, state.phase, label, JSON.stringify(state), Date.now(), state.id],
  };
}

export async function saveSnapshot(state: GameState, label = ''): Promise<void> {
  const now = Date.now();
  const createdAt = Number.isFinite(state.createdAt) ? state.createdAt : now;
  const updatedAt = Number.isFinite(state.updatedAt) ? state.updatedAt : now;
  await batch([
    {
      sql: `INSERT OR IGNORE INTO games (id, room_id, phase, round, winner, state_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        state.id,
        state.roomId,
        state.phase,
        state.round,
        state.winner ?? null,
        JSON.stringify(state),
        createdAt,
        updatedAt,
      ],
    },
    snapshotStatement(state, label),
  ]);
}

/** The latest undo points. `game` is SQL for the game's id, with `arg` as its one parameter. */
export function snapshotList(game: string, arg: string, limit = 80): Statement {
  return {
    sql: `SELECT id, seq, round, phase, label, created_at FROM game_snapshots
     WHERE game_id = ${game} ORDER BY seq DESC, id DESC LIMIT ?`,
    args: [arg, limit],
  };
}

export async function listSnapshots(gameId: string, limit = 80): Promise<SnapshotSummary[]> {
  const { sql, args } = snapshotList('?', gameId, limit);
  return readSnapshotRows(await all<SnapshotRow>(sql, ...args));
}

export function readSnapshotRows(rows: SnapshotRow[]): SnapshotSummary[] {
  return rows.map((row) => ({
    id: Number(row.id),
    seq: Number(row.seq),
    round: Number(row.round),
    phase: String(row.phase ?? ''),
    label: String(row.label ?? ''),
    createdAt: Number(row.created_at),
  }));
}

export async function loadSnapshot(gameId: string, snapshotId: number): Promise<GameState | undefined> {
  const row = await get<Pick<GameRow, 'state_json'>>(
    'SELECT state_json FROM game_snapshots WHERE game_id = ? AND id = ?',
    gameId,
    snapshotId,
  );
  if (!row) return undefined;
  try {
    return JSON.parse(row.state_json) as GameState;
  } catch {
    return undefined;
  }
}

export async function deleteSnapshotsFrom(gameId: string, seq: number): Promise<void> {
  await run('DELETE FROM game_snapshots WHERE game_id = ? AND seq >= ?', gameId, seq);
}

export async function loadLatestSnapshot(gameId: string): Promise<GameState | undefined> {
  const row = await get<Pick<GameRow, 'state_json'>>(
    'SELECT state_json FROM game_snapshots WHERE game_id = ? ORDER BY seq DESC, id DESC LIMIT 1',
    gameId,
  );
  if (!row) return undefined;
  try {
    return JSON.parse(row.state_json) as GameState;
  } catch {
    return undefined;
  }
}

export async function deleteLatestSnapshot(gameId: string): Promise<void> {
  const row = await get<{ id: number }>(
    'SELECT id FROM game_snapshots WHERE game_id = ? ORDER BY seq DESC, id DESC LIMIT 1',
    gameId,
  );
  if (row) await run('DELETE FROM game_snapshots WHERE id = ?', row.id);
}

export async function deleteRoom(roomId: string): Promise<void> {
  await batch([clearGhostMessages(roomId), clearAvatars(roomId), { sql: 'DELETE FROM rooms WHERE id = ?', args: [roomId] }]);
}

export async function hasSnapshot(gameId: string): Promise<boolean> {
  const row = await get<{ present?: number }>(
    'SELECT 1 AS present FROM game_snapshots WHERE game_id = ? LIMIT 1',
    gameId,
  );
  return Boolean(row);
}

import { all, batch, get, run } from '../db.js';
import { roleDefinition } from '../../shared/roles.js';
import type { GameState } from '../game/types.js';
import type { GameRow, SnapshotRow, SnapshotSummary } from './common.js';

export async function saveGameState(state: GameState): Promise<void> {
  const createdAt = Number.isFinite(state.createdAt) ? state.createdAt : Date.now();
  const updatedAt = Number.isFinite(state.updatedAt) ? state.updatedAt : Date.now();
  const now = Date.now();
  const stateJson = JSON.stringify(state);

  const statements: Array<{ sql: string; args: Array<string | number | null> }> = [
    {
      sql: `INSERT INTO games (id, room_id, phase, round, winner, state_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         room_id = excluded.room_id,
         phase = excluded.phase,
         round = excluded.round,
         winner = excluded.winner,
         state_json = excluded.state_json,
         updated_at = excluded.updated_at`,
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

  for (const player of state.players) {
    const team = roleDefinition(player.role)?.team ?? 'village';
    statements.push({
      sql: `INSERT INTO assignments (game_id, player_id, role_key, team, alive, flags_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
      args: [
        state.id,
        player.id,
        player.role,
        team,
        player.alive ? 1 : 0,
        JSON.stringify(player.flags ?? {}),
      ],
    });
  }

  for (const entry of state.log ?? []) {
    statements.push({
      sql: 'INSERT OR IGNORE INTO log_entries (id, game_id, time, type, detail_json) VALUES (?, ?, ?, ?, ?)',
      args: [entry.id, state.id, entry.at, entry.type, JSON.stringify(entry.detail ?? {})],
    });
  }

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

  await batch(statements);
}

export async function loadGameForRoom(roomId: string): Promise<GameState | undefined> {
  const row = await get<GameRow>(
    'SELECT state_json FROM games WHERE room_id = ? ORDER BY updated_at DESC, created_at DESC, rowid DESC LIMIT 1',
    roomId,
  );
  if (!row) return undefined;
  try {
    return JSON.parse(row.state_json) as GameState;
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
    {
      sql: `INSERT INTO game_snapshots (game_id, seq, round, phase, label, state_json, created_at)
       SELECT ?, COALESCE(MAX(seq), 0) + 1, ?, ?, ?, ?, ? FROM game_snapshots WHERE game_id = ?`,
      args: [state.id, state.round, state.phase, label, JSON.stringify(state), now, state.id],
    },
  ]);
}

export async function listSnapshots(gameId: string, limit = 80): Promise<SnapshotSummary[]> {
  const rows = await all<SnapshotRow>(
    `SELECT id, seq, round, phase, label, created_at FROM game_snapshots
     WHERE game_id = ? ORDER BY seq DESC, id DESC LIMIT ?`,
    gameId,
    limit,
  );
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
  const row = await get<GameRow>(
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
  const row = await get<GameRow>(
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
  await run('DELETE FROM rooms WHERE id = ?', roomId);
}

export async function hasSnapshot(gameId: string): Promise<boolean> {
  const row = await get<{ present?: number }>(
    'SELECT 1 AS present FROM game_snapshots WHERE game_id = ? LIMIT 1',
    gameId,
  );
  return Boolean(row);
}

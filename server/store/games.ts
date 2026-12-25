import { db } from '../db.js';
import { roleDefinition } from '../../shared/roles.js';
import type { GameState } from '../game/types.js';
import { withTransaction } from './common.js';
import type { GameRow, SnapshotRow, SnapshotSummary } from './common.js';

export function saveGameState(state: GameState): void {
  withTransaction(() => {
    const createdAt = Number.isFinite(state.createdAt) ? state.createdAt : Date.now();
    const updatedAt = Number.isFinite(state.updatedAt) ? state.updatedAt : Date.now();
    const now = Date.now();
    const stateJson = JSON.stringify(state);

    db.prepare(
      `INSERT INTO games (id, room_id, phase, round, winner, state_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         room_id = excluded.room_id,
         phase = excluded.phase,
         round = excluded.round,
         winner = excluded.winner,
         state_json = excluded.state_json,
         updated_at = excluded.updated_at`,
    ).run(
      state.id,
      state.roomId,
      state.phase,
      state.round,
      state.winner ?? null,
      stateJson,
      createdAt,
      updatedAt,
    );

    db.prepare('DELETE FROM assignments WHERE game_id = ?').run(state.id);
    const insertAssignment = db.prepare(
      `INSERT INTO assignments (game_id, player_id, role_key, team, alive, flags_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const player of state.players) {
      const team = roleDefinition(player.role)?.team ?? 'village';
      insertAssignment.run(
        state.id,
        player.id,
        player.role,
        team,
        player.alive ? 1 : 0,
        JSON.stringify(player.flags ?? {}),
      );
    }

    const insertLog = db.prepare(
      'INSERT OR IGNORE INTO log_entries (id, game_id, time, type, detail_json) VALUES (?, ?, ?, ?, ?)',
    );
    for (const entry of state.log ?? []) {
      insertLog.run(
        entry.id,
        state.id,
        entry.at,
        entry.type,
        JSON.stringify(entry.detail ?? {}),
      );
    }

    if (state.night) {
      db.prepare('DELETE FROM actions WHERE game_id = ? AND round = ?').run(state.id, state.round);
      const insertAction = db.prepare(
        `INSERT OR REPLACE INTO actions (id, game_id, round, actor_id, type, target_id, payload_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const [stepId, action] of Object.entries(state.night.actions ?? {})) {
        if (!action) continue;
        insertAction.run(
          `${state.id}:${state.round}:${stepId}`,
          state.id,
          state.round,
          action.actorId,
          action.kind,
          action.targetId ?? null,
          JSON.stringify(action),
          now,
        );
      }
    }
  });
}

export function loadGameForRoom(roomId: string): GameState | undefined {
  const row = db
    .prepare('SELECT state_json FROM games WHERE room_id = ? ORDER BY updated_at DESC, created_at DESC, rowid DESC LIMIT 1')
    .get(roomId) as unknown as GameRow | undefined;
  if (!row) return undefined;
  try {
    return JSON.parse(row.state_json) as GameState;
  } catch {
    return undefined;
  }
}

export function listActiveGameStates(): Array<{ roomId: string; state: GameState }> {
  const rows = db
    .prepare('SELECT room_id, state_json FROM games')
    .all() as Array<{ room_id: string; state_json: string }>;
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

export function saveSnapshot(state: GameState, label = ''): void {
  withTransaction(() => {
    const now = Date.now();
    db.prepare(
      `INSERT OR IGNORE INTO games (id, room_id, phase, round, winner, state_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      state.id,
      state.roomId,
      state.phase,
      state.round,
      state.winner ?? null,
      JSON.stringify(state),
      Number.isFinite(state.createdAt) ? state.createdAt : now,
      Number.isFinite(state.updatedAt) ? state.updatedAt : now,
    );
    const seqRow = db
      .prepare('SELECT COALESCE(MAX(seq), 0) AS seq FROM game_snapshots WHERE game_id = ?')
      .get(state.id) as { seq: number } | undefined;
    const nextSeq = Number(seqRow?.seq ?? 0) + 1;
    db.prepare(
      'INSERT INTO game_snapshots (game_id, seq, round, phase, label, state_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(state.id, nextSeq, state.round, state.phase, label, JSON.stringify(state), now);
  });
}

export function listSnapshots(gameId: string, limit = 80): SnapshotSummary[] {
  const rows = db
    .prepare(
      `SELECT id, seq, round, phase, label, created_at FROM game_snapshots
       WHERE game_id = ? ORDER BY seq DESC, id DESC LIMIT ?`,
    )
    .all(gameId, limit) as unknown as SnapshotRow[];
  return rows.map((row) => ({
    id: Number(row.id),
    seq: Number(row.seq),
    round: Number(row.round),
    phase: String(row.phase ?? ''),
    label: String(row.label ?? ''),
    createdAt: Number(row.created_at),
  }));
}

export function loadSnapshot(gameId: string, snapshotId: number): GameState | undefined {
  const row = db
    .prepare('SELECT state_json FROM game_snapshots WHERE game_id = ? AND id = ?')
    .get(gameId, snapshotId) as unknown as GameRow | undefined;
  if (!row) return undefined;
  try {
    return JSON.parse(row.state_json) as GameState;
  } catch {
    return undefined;
  }
}

export function deleteSnapshotsFrom(gameId: string, seq: number): void {
  db.prepare('DELETE FROM game_snapshots WHERE game_id = ? AND seq >= ?').run(gameId, seq);
}

export function loadLatestSnapshot(gameId: string): GameState | undefined {
  const row = db
    .prepare('SELECT state_json FROM game_snapshots WHERE game_id = ? ORDER BY seq DESC, id DESC LIMIT 1')
    .get(gameId) as unknown as GameRow | undefined;
  if (!row) return undefined;
  try {
    return JSON.parse(row.state_json) as GameState;
  } catch {
    return undefined;
  }
}

export function deleteLatestSnapshot(gameId: string): void {
  const row = db
    .prepare('SELECT id FROM game_snapshots WHERE game_id = ? ORDER BY seq DESC, id DESC LIMIT 1')
    .get(gameId) as { id: number } | undefined;
  if (row) db.prepare('DELETE FROM game_snapshots WHERE id = ?').run(row.id);
}

export function deleteRoom(roomId: string): void {
  db.prepare('DELETE FROM rooms WHERE id = ?').run(roomId);
}

export function hasSnapshot(gameId: string): boolean {
  const row = db
    .prepare('SELECT 1 AS present FROM game_snapshots WHERE game_id = ? LIMIT 1')
    .get(gameId) as { present?: number } | undefined;
  return Boolean(row);
}

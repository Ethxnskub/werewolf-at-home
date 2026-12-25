import { randomUUID } from 'node:crypto';
import {
  createDealtGame,
  judgeTeenageWerewolf,
  markPlayerReady,
  overrideEndGame,
  overrideKill,
  overrideRevive,
  overrideSetRole,
  validateRoleSetup,
} from '../game/engine.js';
import {
  deleteLatestSnapshot,
  deleteSnapshotsFrom,
  listPlayers,
  listSnapshots,
  loadGameForRoom,
  loadLatestSnapshot,
  loadSnapshot,
  saveGameState,
  saveSnapshot,
  updateRoomSettings,
  updateRoomStatus,
} from '../store.js';
import { broadcastLobbyUpdated, broadcastRoom, emitSafe } from '../realtime.js';
import {
  aliveIds,
  asString,
  commitState,
  emitGameEndedIfNeeded,
  emitNightPromptIfNeeded,
  emitPlayerDied,
  newlyDead,
  reply,
  requireAuth,
  requireModerator,
  requirePlayer,
  requireState,
} from '../socketSupport.js';
import type { HandlerContext } from './context.js';

export function registerGameHandlers({ io, socket, handle }: HandlerContext): void {
  handle('game.start', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    if (ctx.room.status !== 'LOBBY') {
      reply(ack, { ok: false, error: 'This game has already started.' });
      return;
    }
    const existingState = loadGameForRoom(ctx.room.id);
    if (existingState && existingState.phase !== 'LOBBY') {
      reply(ack, { ok: false, error: 'This game has already started.' });
      return;
    }
    const rawCounts = data.roleCounts;
    if (!rawCounts || typeof rawCounts !== 'object' || Array.isArray(rawCounts)) {
      reply(ack, { ok: false, error: 'Role counts are required.' });
      return;
    }
    const roleCounts: Record<string, number> = {};
    for (const [roleKey, rawValue] of Object.entries(rawCounts as Record<string, unknown>)) {
      const value = typeof rawValue === 'number' ? rawValue : Number(rawValue);
      roleCounts[roleKey] = value;
    }
    const players = [...listPlayers(ctx.room.id)].sort((a, b) => a.seatNo - b.seatNo);
    if (players.length < 5 || players.length > 20) {
      reply(ack, { ok: false, error: 'A game needs between 5 and 20 players.' });
      return;
    }
    const settingsPatch: { revealOnDeath?: boolean; amuletOn?: boolean } = {};
    if (data.settings && typeof data.settings === 'object' && !Array.isArray(data.settings)) {
      const rawSettings = data.settings as Record<string, unknown>;
      if (typeof rawSettings.revealOnDeath === 'boolean') {
        settingsPatch.revealOnDeath = rawSettings.revealOnDeath;
      }
      if (typeof rawSettings.amuletOn === 'boolean') {
        settingsPatch.amuletOn = rawSettings.amuletOn;
      }
    }
    let currentRoom = ctx.room;
    if (settingsPatch.revealOnDeath !== undefined || settingsPatch.amuletOn !== undefined) {
      const updated = updateRoomSettings(ctx.room.id, settingsPatch);
      if (updated) currentRoom = updated;
    }
    const setupError = validateRoleSetup(
      players.length,
      roleCounts,
      currentRoom.amuletOn,
    );
    if (setupError) {
      reply(ack, { ok: false, error: setupError });
      return;
    }
    const state = createDealtGame({
      gameId: randomUUID(),
      roomId: currentRoom.id,
      roomCode: currentRoom.code,
      players: players.map((player) => ({
        id: player.id,
        name: player.name,
        seatNo: player.seatNo,
        connected: player.connected,
        language: player.language,
        tokenHash: player.tokenHash,
      })),
      roleCounts,
      settings: {
        revealOnDeath: currentRoom.revealOnDeath,
        amuletOn: currentRoom.amuletOn,
      },
    });
    saveGameState(state);
    updateRoomStatus(currentRoom.id, 'PLAYING');
    broadcastRoom(io, currentRoom.id);
    emitSafe(io, currentRoom.id, 'card.dealt', { phase: 'DEALING' });
    broadcastLobbyUpdated(io, currentRoom.id);
    reply(ack, { ok: true, gameId: state.id, phase: state.phase });
  });

  handle('player.ready', (_data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DEALING') {
      reply(ack, { ok: false, error: 'The game is not dealing.' });
      return;
    }
    if (!state.players.some((player) => player.id === playerId)) {
      reply(ack, { ok: false, error: 'You are not part of this game.' });
      return;
    }
    saveSnapshot(state);
    markPlayerReady(state, playerId);
    commitState(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });

  handle('history.restore', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    const snapshotId = Number(data.snapshotId);
    if (!Number.isFinite(snapshotId)) {
      reply(ack, { ok: false, error: 'Choose a history point.' });
      return;
    }
    const summary = listSnapshots(state.id, 500).find((entry) => entry.id === snapshotId);
    const previous = summary ? loadSnapshot(state.id, snapshotId) : undefined;
    if (!summary || !previous) {
      reply(ack, { ok: false, error: 'That history point is gone.' });
      return;
    }
    previous.updatedAt = Date.now();
    saveGameState(previous);
    deleteSnapshotsFrom(state.id, summary.seq);
    broadcastRoom(io, previous.roomId);
    emitGameEndedIfNeeded(io, previous);
    emitNightPromptIfNeeded(io, previous);
    reply(ack, { ok: true, phase: previous.phase, round: previous.round });
  });

  handle('moderator.override', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    const action = asString(data.action);
    if (!action) {
      reply(ack, { ok: false, error: 'An override action is required.' });
      return;
    }
    if (action === 'undo') {
      const snapshot = loadLatestSnapshot(state.id);
      if (!snapshot) {
        reply(ack, { ok: false, error: 'Nothing to undo' });
        return;
      }
      snapshot.updatedAt = Date.now();
      saveGameState(snapshot);
      deleteLatestSnapshot(state.id);
      broadcastRoom(io, snapshot.roomId);
      if (snapshot.phase === 'ENDED') {
        emitSafe(io, snapshot.roomId, 'game.ended', {
          winner: snapshot.winner,
          winners: [...snapshot.winners],
        });
      }
      reply(ack, { ok: true, phase: snapshot.phase });
      return;
    }
    const playerId = asString(data.playerId);
    if (action === 'kill' || action === 'revive' || action === 'setRole') {
      if (!playerId) {
        reply(ack, { ok: false, error: 'A player is required.' });
        return;
      }
    }
    if (action === 'setRole') {
      const roleKey = asString(data.roleKey);
      if (!roleKey) {
        reply(ack, { ok: false, error: 'A role is required.' });
        return;
      }
      saveSnapshot(state);
      const result = overrideSetRole(state, playerId as string, roleKey);
      if (!result.ok) {
        reply(ack, { ok: false, error: result.error ?? 'Override rejected.' });
        return;
      }
      commitState(io, state);
      reply(ack, { ok: true, phase: state.phase });
      return;
    }
    if (action === 'kill') {
      const before = aliveIds(state);
      saveSnapshot(state);
      const result = overrideKill(state, playerId as string);
      if (!result.ok) {
        reply(ack, { ok: false, error: result.error ?? 'Override rejected.' });
        return;
      }
      const deaths = newlyDead(state, before);
      commitState(io, state);
      emitPlayerDied(io, state, deaths);
      emitGameEndedIfNeeded(io, state);
      reply(ack, { ok: true, phase: state.phase });
      return;
    }
    if (action === 'teenage') {
      if (!playerId) {
        reply(ack, { ok: false, error: 'A player is required.' });
        return;
      }
      const before = aliveIds(state);
      saveSnapshot(state);
      const result = judgeTeenageWerewolf(state, playerId as string, Boolean(data.said));
      if (!result.ok) {
        deleteLatestSnapshot(state.id);
        reply(ack, { ok: false, error: result.error ?? 'Judgment rejected.' });
        return;
      }
      const deaths = newlyDead(state, before);
      commitState(io, state);
      if (deaths.length > 0) emitPlayerDied(io, state, deaths);
      emitGameEndedIfNeeded(io, state);
      reply(ack, { ok: true, phase: state.phase });
      return;
    }
    if (action === 'revive') {
      saveSnapshot(state);
      const result = overrideRevive(state, playerId as string);
      if (!result.ok) {
        reply(ack, { ok: false, error: result.error ?? 'Override rejected.' });
        return;
      }
      commitState(io, state);
      reply(ack, { ok: true, phase: state.phase });
      return;
    }
    if (action === 'endGame') {
      const winner = asString(data.winner);
      if (!winner) {
        reply(ack, { ok: false, error: 'A winner is required.' });
        return;
      }
      saveSnapshot(state);
      const result = overrideEndGame(state, winner);
      if (!result.ok) {
        reply(ack, { ok: false, error: result.error ?? 'Override rejected.' });
        return;
      }
      commitState(io, state);
      emitGameEndedIfNeeded(io, state);
      reply(ack, { ok: true, phase: state.phase });
      return;
    }
    reply(ack, { ok: false, error: 'Unknown override action.' });
  });

  handle('game.playAgain', (_data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'ENDED') {
      reply(ack, { ok: false, error: 'The game has not ended yet.' });
      return;
    }
    const records = listPlayers(ctx.room.id);
    const recordMap = new Map(records.map((record) => [record.id, record]));
    const players = [...state.players]
      .sort((a, b) => a.seatNo - b.seatNo)
      .map((player) => {
        const record = recordMap.get(player.id);
        return {
          id: player.id,
          name: player.name,
          seatNo: player.seatNo,
          connected: record?.connected ?? player.connected,
          language: record?.language ?? player.language,
          tokenHash: player.tokenHash,
        };
      });
    if (players.length < 5 || players.length > 20) {
      reply(ack, { ok: false, error: 'A game needs between 5 and 20 players.' });
      return;
    }
    const setupError = validateRoleSetup(
      players.length,
      state.roleCounts,
      state.settings.amuletOn,
    );
    if (setupError) {
      reply(ack, { ok: false, error: setupError });
      return;
    }
    const nextState = createDealtGame({
      gameId: randomUUID(),
      roomId: ctx.room.id,
      roomCode: ctx.room.code,
      players,
      roleCounts: { ...state.roleCounts },
      settings: { ...state.settings },
    });
    saveGameState(nextState);
    updateRoomStatus(ctx.room.id, 'PLAYING');
    broadcastRoom(io, ctx.room.id);
    emitSafe(io, ctx.room.id, 'card.dealt', { phase: 'DEALING' });
    broadcastLobbyUpdated(io, ctx.room.id);
    reply(ack, { ok: true, gameId: nextState.id, phase: nextState.phase });
  });
}

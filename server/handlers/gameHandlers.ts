import { randomUUID } from 'node:crypto';
import {
  beginNight,
  canMarkReady,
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
  listSpectators,
  loadGameForRoom,
  loadLatestSnapshot,
  loadSnapshot,
  replaceLoadedGame,
  resetSpectatorAccess,
  saveGameState,
  saveNewGame,
  seatSpectator,
  stageSnapshot,
  updateRoomSettings,
} from '../store.js';
import { broadcastLobbyUpdated, broadcastRoom, emitSafe } from '../realtime.js';
import {
  aliveIds,
  asString,
  asStringArray,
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

function parseRoleCounts(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return Object.fromEntries(
    Object.entries(raw).map(([roleKey, value]) => [roleKey, typeof value === 'number' ? value : Number(value)]),
  );
}

/** Player names are unique in a room, watcher names are not. */
function freeName(name: string, taken: Set<string>): string {
  let candidate = name;
  for (let n = 2; taken.has(candidate.toLowerCase()); n += 1) candidate = `${name} ${n}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

export function registerGameHandlers({ io, socket, handle }: HandlerContext): void {
  handle('game.start', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    if (ctx.room.status !== 'LOBBY') {
      reply(ack, { ok: false, error: 'This game has already started.' });
      return;
    }
    const existingState = await loadGameForRoom(ctx.room.id);
    if (existingState && existingState.phase !== 'LOBBY') {
      reply(ack, { ok: false, error: 'This game has already started.' });
      return;
    }
    const roleCounts = parseRoleCounts(data.roleCounts);
    if (!roleCounts) {
      reply(ack, { ok: false, error: 'Role counts are required.' });
      return;
    }
    const players = [...(await listPlayers(ctx.room.id))].sort((a, b) => a.seatNo - b.seatNo);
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
      const updated = await updateRoomSettings(ctx.room.id, settingsPatch);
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
        timers: currentRoom.timers,
      },
    });
    await saveNewGame(state);
    await broadcastRoom(io, currentRoom.id);
    emitSafe(io, currentRoom.id, 'card.dealt', { phase: 'DEALING' });
    await broadcastLobbyUpdated(io, currentRoom.id);
    reply(ack, { ok: true, gameId: state.id, phase: state.phase });
  });

  handle('player.ready', async (_data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    const self = state.players.find((player) => player.id === playerId);
    if (!self) {
      reply(ack, { ok: false, error: 'You are not part of this game.' });
      return;
    }
    // Phones repeat this until they see it recorded, so a repeat is not an error.
    if (self.ready) {
      reply(ack, { ok: true, phase: state.phase });
      return;
    }
    if (!canMarkReady(state)) {
      reply(ack, { ok: false, error: 'The game is not dealing.' });
      return;
    }
    // Looking at a card late is not a step the moderator would want to undo.
    if (state.phase === 'DEALING') stageSnapshot(state);
    markPlayerReady(state, playerId);
    await commitState(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });

  handle('game.beginNight', async (_data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DEALING') {
      reply(ack, { ok: false, error: 'The game is not dealing.' });
      return;
    }
    stageSnapshot(state);
    beginNight(state, 1);
    await commitState(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });

  handle('history.restore', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    const snapshotId = Number(data.snapshotId);
    if (!Number.isFinite(snapshotId)) {
      reply(ack, { ok: false, error: 'Choose a history point.' });
      return;
    }
    const summary = (await listSnapshots(state.id, 500)).find((entry) => entry.id === snapshotId);
    const previous = summary ? await loadSnapshot(state.id, snapshotId) : undefined;
    if (!summary || !previous) {
      reply(ack, { ok: false, error: 'That history point is gone.' });
      return;
    }
    previous.updatedAt = Date.now();
    replaceLoadedGame(state, previous);
    await saveGameState(previous);
    await deleteSnapshotsFrom(state.id, summary.seq);
    await broadcastRoom(io, previous.roomId);
    emitGameEndedIfNeeded(io, previous);
    emitNightPromptIfNeeded(io, previous);
    reply(ack, { ok: true, phase: previous.phase, round: previous.round });
  });

  handle('moderator.override', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    const action = asString(data.action);
    if (!action) {
      reply(ack, { ok: false, error: 'An override action is required.' });
      return;
    }
    if (action === 'undo') {
      const snapshot = await loadLatestSnapshot(state.id);
      if (!snapshot) {
        reply(ack, { ok: false, error: 'Nothing to undo' });
        return;
      }
      snapshot.updatedAt = Date.now();
      replaceLoadedGame(state, snapshot);
      await saveGameState(snapshot);
      await deleteLatestSnapshot(state.id);
      await broadcastRoom(io, snapshot.roomId);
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
      stageSnapshot(state);
      const result = overrideSetRole(state, playerId as string, roleKey);
      if (!result.ok) {
        reply(ack, { ok: false, error: result.error ?? 'Override rejected.' });
        return;
      }
      await commitState(io, state);
      reply(ack, { ok: true, phase: state.phase });
      return;
    }
    if (action === 'kill') {
      const before = aliveIds(state);
      stageSnapshot(state);
      const result = overrideKill(state, playerId as string);
      if (!result.ok) {
        reply(ack, { ok: false, error: result.error ?? 'Override rejected.' });
        return;
      }
      const deaths = newlyDead(state, before);
      await commitState(io, state);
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
      stageSnapshot(state);
      const result = judgeTeenageWerewolf(state, playerId as string, Boolean(data.said));
      if (!result.ok) {
        reply(ack, { ok: false, error: result.error ?? 'Judgment rejected.' });
        return;
      }
      const deaths = newlyDead(state, before);
      await commitState(io, state);
      if (deaths.length > 0) emitPlayerDied(io, state, deaths);
      emitGameEndedIfNeeded(io, state);
      reply(ack, { ok: true, phase: state.phase });
      return;
    }
    if (action === 'revive') {
      stageSnapshot(state);
      const result = overrideRevive(state, playerId as string);
      if (!result.ok) {
        reply(ack, { ok: false, error: result.error ?? 'Override rejected.' });
        return;
      }
      await commitState(io, state);
      reply(ack, { ok: true, phase: state.phase });
      return;
    }
    if (action === 'endGame') {
      const winner = asString(data.winner);
      if (!winner) {
        reply(ack, { ok: false, error: 'A winner is required.' });
        return;
      }
      stageSnapshot(state);
      const result = overrideEndGame(state, winner);
      if (!result.ok) {
        reply(ack, { ok: false, error: result.error ?? 'Override rejected.' });
        return;
      }
      await commitState(io, state);
      emitGameEndedIfNeeded(io, state);
      reply(ack, { ok: true, phase: state.phase });
      return;
    }
    reply(ack, { ok: false, error: 'Unknown override action.' });
  });

  handle('game.playAgain', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'ENDED') {
      reply(ack, { ok: false, error: 'The game has not ended yet.' });
      return;
    }
    const records = await listPlayers(ctx.room.id);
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
    const joining = new Set(asStringArray(data.spectatorIds) ?? []);
    const newcomers = joining.size
      ? (await listSpectators(ctx.room.id)).filter((spectator) => joining.has(spectator.id))
      : [];
    const taken = new Set([...players, ...records].map((player) => player.name.toLowerCase()));
    const seating = newcomers.flatMap((spectator) => {
      const name = freeName(spectator.name, taken);
      const seatNo = Math.max(0, ...players.map((player) => player.seatNo)) + 1;
      const { id, language, tokenHash } = spectator;
      players.push({ id, name, seatNo, connected: true, language, tokenHash });
      return seatSpectator(spectator, name, seatNo);
    });
    const roleCounts = parseRoleCounts(data.roleCounts) ?? { ...state.roleCounts };
    if (players.length < 5 || players.length > 20) {
      reply(ack, { ok: false, error: 'A game needs between 5 and 20 players.' });
      return;
    }
    const setupError = validateRoleSetup(
      players.length,
      roleCounts,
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
      roleCounts,
      settings: { ...state.settings, timers: ctx.room.timers },
    });
    await saveNewGame(nextState, state, [...seating, resetSpectatorAccess(ctx.room.id)]);
    await broadcastRoom(io, ctx.room.id);
    emitSafe(io, ctx.room.id, 'card.dealt', { phase: 'DEALING' });
    await broadcastLobbyUpdated(io, ctx.room.id);
    reply(ack, { ok: true, gameId: nextState.id, phase: nextState.phase });
  });
}

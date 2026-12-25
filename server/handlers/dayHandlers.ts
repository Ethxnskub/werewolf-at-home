import {
  castVote,
  endDay,
  extendDay,
  nominate,
  pauseDay,
  resolveVote,
  secondNomination,
} from '../game/engine.js';
import { saveSnapshot } from '../store.js';
import {
  aliveIds,
  asString,
  commitState,
  emitGameEndedIfNeeded,
  emitNightPromptIfNeeded,
  emitPlayerDied,
  emitVoteResult,
  newlyDead,
  reply,
  requireAuth,
  requireModerator,
  requirePlayer,
  requireState,
} from '../socketSupport.js';
import type { HandlerContext } from './context.js';

export function registerDayHandlers({ io, socket, handle }: HandlerContext): void {
  handle('nomination.make', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAY') {
      reply(ack, { ok: false, error: 'Nominations only happen during the day.' });
      return;
    }
    const nomineeId = asString(data.nomineeId);
    if (!nomineeId) {
      reply(ack, { ok: false, error: 'A nominee is required.' });
      return;
    }
    saveSnapshot(state);
    const result = nominate(state, playerId, nomineeId);
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Nomination rejected.' });
      return;
    }
    commitState(io, state);
    reply(ack, { ok: true });
  });

  handle('nomination.second', (_data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAY') {
      reply(ack, { ok: false, error: 'There is no nomination to second.' });
      return;
    }
    const beforeAlive = aliveIds(state);
    const beforeLastResult = state.day?.lastVoteResult ?? null;
    const beforeNominationResult = state.day?.nomination?.result ?? null;
    saveSnapshot(state);
    const result = secondNomination(state, playerId);
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Second rejected.' });
      return;
    }
    const deaths = newlyDead(state, beforeAlive);
    const voteResult =
      state.day?.nomination?.result ??
      (state.day?.lastVoteResult &&
      (state.day.lastVoteResult !== beforeLastResult ||
        state.day.lastVoteResult !== beforeNominationResult)
        ? state.day.lastVoteResult
        : null);
    commitState(io, state);
    emitPlayerDied(io, state, deaths);
    if (voteResult) emitVoteResult(io, state, voteResult);
    emitGameEndedIfNeeded(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });

  handle('vote.cast', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'VOTING') {
      reply(ack, { ok: false, error: 'Voting is not open.' });
      return;
    }
    const choice = data.choice;
    if (choice !== 'live' && choice !== 'die') {
      reply(ack, { ok: false, error: 'Choose live or die.' });
      return;
    }
    const beforeAlive = aliveIds(state);
    const beforeLastResult = state.day?.lastVoteResult ?? null;
    saveSnapshot(state);
    const result = castVote(state, playerId, choice);
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Vote rejected.' });
      return;
    }
    const deaths = newlyDead(state, beforeAlive);
    const voteResult =
      state.day?.nomination?.result ??
      (state.day?.lastVoteResult && state.day.lastVoteResult !== beforeLastResult
        ? state.day.lastVoteResult
        : null);
    commitState(io, state);
    if (voteResult) emitVoteResult(io, state, voteResult);
    emitPlayerDied(io, state, deaths);
    emitGameEndedIfNeeded(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, resolved: Boolean(result.resolved) });
  });

  handle('vote.resolve', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'VOTING') {
      reply(ack, { ok: false, error: 'Voting is not open.' });
      return;
    }
    const martyrSacrifice = data.martyrSacrifice === true;
    saveSnapshot(state);
    const result = resolveVote(state, { martyrSacrifice });
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Vote could not be resolved.' });
      return;
    }
    const voteResult =
      result.result ?? state.day?.nomination?.result ?? state.day?.lastVoteResult ?? null;
    commitState(io, state);
    if (voteResult) emitVoteResult(io, state, voteResult);
    emitGameEndedIfNeeded(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });

  handle('day.pause', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAY' && state.phase !== 'VOTING') {
      reply(ack, { ok: false, error: 'Day is not active.' });
      return;
    }
    if (typeof data.paused !== 'boolean') {
      reply(ack, { ok: false, error: 'A paused value is required.' });
      return;
    }
    saveSnapshot(state);
    pauseDay(state, data.paused);
    commitState(io, state);
    reply(ack, { ok: true, paused: data.paused });
  });

  handle('day.extend', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAY' && state.phase !== 'VOTING') {
      reply(ack, { ok: false, error: 'Day is not active.' });
      return;
    }
    if (typeof data.ms !== 'number' || !Number.isFinite(data.ms) || data.ms <= 0) {
      reply(ack, { ok: false, error: 'A positive duration is required.' });
      return;
    }
    saveSnapshot(state);
    extendDay(state, data.ms);
    commitState(io, state);
    reply(ack, { ok: true });
  });

  handle('day.end', (_data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAY' && state.phase !== 'VOTING') {
      reply(ack, { ok: false, error: 'Day is not active.' });
      return;
    }
    const beforeLastResult = state.day?.lastVoteResult ?? null;
    saveSnapshot(state);
    endDay(state);
    const voteResult =
      state.day?.nomination?.result ??
      (state.day?.lastVoteResult && state.day.lastVoteResult !== beforeLastResult
        ? state.day.lastVoteResult
        : null);
    commitState(io, state);
    if (voteResult) emitVoteResult(io, state, voteResult);
    emitGameEndedIfNeeded(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });
}

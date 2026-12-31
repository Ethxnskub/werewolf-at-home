import {
  castVote,
  endDay,
  extendDay,
  nominate,
  pauseDay,
  resolveVote,
  secondNomination,
  voteToEndDay,
} from '../game/engine.js';
import { stageSnapshot } from '../store.js';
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
  handle('nomination.make', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = await requireState(ctx.room.id, ack);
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
    stageSnapshot(state);
    const result = nominate(state, playerId, nomineeId);
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Nomination rejected.' });
      return;
    }
    await commitState(io, state);
    reply(ack, { ok: true });
  });

  handle('nomination.second', async (_data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAY') {
      reply(ack, { ok: false, error: 'There is no nomination to second.' });
      return;
    }
    const beforeAlive = aliveIds(state);
    const beforeLastResult = state.day?.lastVoteResult ?? null;
    const beforeNominationResult = state.day?.nomination?.result ?? null;
    stageSnapshot(state);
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
    await commitState(io, state);
    emitPlayerDied(io, state, deaths);
    if (voteResult) emitVoteResult(io, state, voteResult);
    emitGameEndedIfNeeded(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });

  handle('vote.cast', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = await requireState(ctx.room.id, ack);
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
    stageSnapshot(state);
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
    await commitState(io, state);
    if (voteResult) emitVoteResult(io, state, voteResult);
    emitPlayerDied(io, state, deaths);
    emitGameEndedIfNeeded(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, resolved: Boolean(result.resolved) });
  });

  handle('vote.resolve', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'VOTING') {
      reply(ack, { ok: false, error: 'Voting is not open.' });
      return;
    }
    const martyrSacrifice = data.martyrSacrifice === true;
    stageSnapshot(state);
    const result = resolveVote(state, { martyrSacrifice });
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Vote could not be resolved.' });
      return;
    }
    const voteResult =
      result.result ?? state.day?.nomination?.result ?? state.day?.lastVoteResult ?? null;
    await commitState(io, state);
    if (voteResult) emitVoteResult(io, state, voteResult);
    emitGameEndedIfNeeded(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });

  handle('day.pause', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAY' && state.phase !== 'VOTING') {
      reply(ack, { ok: false, error: 'Day is not active.' });
      return;
    }
    if (typeof data.paused !== 'boolean') {
      reply(ack, { ok: false, error: 'A paused value is required.' });
      return;
    }
    stageSnapshot(state);
    pauseDay(state, data.paused);
    await commitState(io, state);
    reply(ack, { ok: true, paused: data.paused });
  });

  handle('day.extend', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAY' && state.phase !== 'VOTING') {
      reply(ack, { ok: false, error: 'Day is not active.' });
      return;
    }
    if (typeof data.ms !== 'number' || !Number.isFinite(data.ms) || data.ms <= 0) {
      reply(ack, { ok: false, error: 'A positive duration is required.' });
      return;
    }
    stageSnapshot(state);
    extendDay(state, data.ms);
    await commitState(io, state);
    reply(ack, { ok: true });
  });

  handle('day.voteEnd', async (data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    const before = aliveIds(state);
    // Undo should return to the day itself, not step through single votes.
    const result = voteToEndDay(state, playerId, data.end === true, () => stageSnapshot(state));
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Vote rejected.' });
      return;
    }
    const deaths = newlyDead(state, before);
    await commitState(io, state);
    emitPlayerDied(io, state, deaths);
    emitGameEndedIfNeeded(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });

  handle('day.end', async (_data, ack) => {
    const ctx = await requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = await requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAY' && state.phase !== 'VOTING') {
      reply(ack, { ok: false, error: 'Day is not active.' });
      return;
    }
    const beforeLastResult = state.day?.lastVoteResult ?? null;
    stageSnapshot(state);
    endDay(state);
    const voteResult =
      state.day?.nomination?.result ??
      (state.day?.lastVoteResult && state.day.lastVoteResult !== beforeLastResult
        ? state.day.lastVoteResult
        : null);
    await commitState(io, state);
    if (voteResult) emitVoteResult(io, state, voteResult);
    emitGameEndedIfNeeded(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });
}

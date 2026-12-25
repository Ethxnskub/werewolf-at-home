import type { NightAction } from '../game/types.js';
import {
  advanceNightStep,
  confirmNight,
  hunterShoot,
  setNightDeaths,
  submitNightAction,
} from '../game/engine.js';
import { currentStep } from '../game/helpers.js';
import { saveSnapshot } from '../store.js';
import { emitSafe } from '../realtime.js';
import {
  aliveIds,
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

export function registerNightHandlers({ io, socket, handle }: HandlerContext): void {
  handle('night.action', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    const playerId = requirePlayer(ctx.auth, ack);
    if (!playerId) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'NIGHT' || !state.night) {
      reply(ack, { ok: false, error: 'It is not night.' });
      return;
    }
    const step = currentStep(state.night);
    if (!step) {
      reply(ack, { ok: false, error: 'There is no active night step.' });
      return;
    }
    const action: Omit<NightAction, 'actorId'> = { kind: step.kind };
    if (data.targetId === null || typeof data.targetId === 'string') {
      action.targetId = data.targetId;
    }
    if (data.targetIds !== undefined) {
      const targetIds = asStringArray(data.targetIds);
      if (!targetIds) {
        reply(ack, { ok: false, error: 'Invalid targets.' });
        return;
      }
      action.targetIds = targetIds;
    }
    if (typeof data.choice === 'string') action.choice = data.choice;
    if (typeof data.text === 'string') action.text = data.text;
    saveSnapshot(state);
    const result = submitNightAction(state, playerId, action);
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Action rejected.' });
      return;
    }
    commitState(io, state);
    reply(ack, { ok: true });
  });

  handle('moderator.nightAction', (_data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    reply(ack, { ok: false, error: 'Players make their own night choices from their phones.' });
  });

  handle('night.next', (_data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'NIGHT') {
      reply(ack, { ok: false, error: 'It is not night.' });
      return;
    }
    saveSnapshot(state);
    advanceNightStep(state);
    commitState(io, state);
    const nextPhase: string = state.phase;
    if (nextPhase === 'DAWN_REVIEW') {
      emitSafe(io, state.roomId, 'night.confirm', { phase: 'DAWN_REVIEW' });
    }
    reply(ack, { ok: true, phase: nextPhase });
  });

  handle('night.setDeaths', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAWN_REVIEW') {
      reply(ack, { ok: false, error: 'Night review is not open.' });
      return;
    }
    const deathIds = asStringArray(data.deathIds);
    if (!deathIds) {
      reply(ack, { ok: false, error: 'Invalid death list.' });
      return;
    }
    saveSnapshot(state);
    const result = setNightDeaths(state, deathIds);
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Could not set deaths.' });
      return;
    }
    commitState(io, state);
    reply(ack, { ok: true });
  });

  handle('night.confirm', (_data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    if (!requireModerator(ctx.auth, ack)) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    if (state.phase !== 'DAWN_REVIEW') {
      reply(ack, { ok: false, error: 'Night review is not open.' });
      return;
    }
    saveSnapshot(state);
    const result = confirmNight(state);
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Could not confirm the night.' });
      return;
    }
    const deaths = [...(state.night?.resolved?.deaths ?? [])];
    commitState(io, state);
    emitPlayerDied(io, state, deaths);
    emitGameEndedIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });

  handle('hunter.shoot', (data, ack) => {
    const ctx = requireAuth(socket, ack);
    if (!ctx) return;
    const state = requireState(ctx.room.id, ack);
    if (!state) return;
    const pending = state.pendingHunterShot;
    if (!pending) {
      reply(ack, { ok: false, error: 'There is no Hunter shot waiting.' });
      return;
    }
    if (ctx.auth.role === 'player') {
      if (ctx.auth.playerId !== pending.hunterId) {
        reply(ack, { ok: false, error: 'You cannot shoot right now.' });
        return;
      }
    } else if (ctx.auth.role !== 'moderator') {
      reply(ack, { ok: false, error: 'Only the Hunter or moderator can do that.' });
      return;
    }
    let targetId: string | null = null;
    if (data.targetId === null) targetId = null;
    else if (typeof data.targetId === 'string') targetId = data.targetId;
    else if (data.targetId !== undefined) {
      reply(ack, { ok: false, error: 'Invalid target.' });
      return;
    }
    const before = aliveIds(state);
    saveSnapshot(state);
    const result = hunterShoot(state, pending.hunterId, targetId);
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error ?? 'Shot rejected.' });
      return;
    }
    const deaths = newlyDead(state, before);
    commitState(io, state);
    emitPlayerDied(io, state, deaths);
    emitGameEndedIfNeeded(io, state);
    emitNightPromptIfNeeded(io, state);
    reply(ack, { ok: true, phase: state.phase });
  });
}

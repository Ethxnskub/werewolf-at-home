import { advanceNightStep, confirmNight, hunterShoot, setNightDeaths, submitNightAction } from '../game/engine.js';
import { currentStep } from '../game/helpers.js';
import type { NightAction } from '../game/types.js';
import { asString, asStringArray, play, refuseReferee, reject, type HandlerContext } from './context.js';

export function registerNightHandlers({ io, member, moderator, player }: HandlerContext): void {
  player('night.action', async ({ loadGame, playerId, data }) => {
    const state = await loadGame();
    if (state.phase !== 'NIGHT' || !state.night) return reject('It is not night.');
    const { kind } = currentStep(state.night) ?? reject('There is no active night step.');
    const choice: Omit<NightAction, 'actorId'> = { kind, choice: asString(data.choice), text: asString(data.text) };
    if (data.targetId === null || typeof data.targetId === 'string') choice.targetId = data.targetId;
    if (data.targetIds !== undefined) choice.targetIds = asStringArray(data.targetIds) ?? reject('Invalid targets.');
    await play(io, state, () => submitNightAction(state, playerId, choice));
  });

  moderator('night.next', async ({ loadGame, data }) => {
    const state = await loadGame();
    // A second tap while the first is still being sent must not skip the next role.
    const open = state.phase === 'NIGHT' && state.night ? (currentStep(state.night)?.id ?? null) : undefined;
    if (data.stepId !== undefined && data.stepId !== open) return { ok: true, phase: state.phase };
    if (state.phase !== 'NIGHT') reject('It is not night.');
    await play(io, state, () => advanceNightStep(state));
    return { ok: true, phase: state.phase };
  });

  moderator('night.setDeaths', async ({ loadGame, data }) => {
    const state = await loadGame();
    if (state.phase !== 'DAWN_REVIEW') reject('Night review is not open.');
    const deathIds = asStringArray(data.deathIds) ?? reject('Invalid death list.');
    await play(io, state, () => setNightDeaths(state, deathIds));
  });

  moderator('night.confirm', async ({ loadGame }) => {
    const state = await loadGame();
    if (state.phase !== 'DAWN_REVIEW') reject('Night review is not open.');
    await play(io, state, () => confirmNight(state));
    return { ok: true, phase: state.phase };
  });

  member('hunter.shoot', async ({ auth, loadGame, data: { targetId = null } }) => {
    const state = await loadGame();
    const { hunterId } = state.pendingHunterShot ?? reject('There is no Hunter shot waiting.');
    if (auth.role === 'spectator') reject('Only the Hunter or moderator can do that.');
    if (auth.role === 'moderator') refuseReferee(state);
    if (auth.role === 'player' && auth.playerId !== hunterId) reject('You cannot shoot right now.');
    if (targetId !== null && typeof targetId !== 'string') return reject('Invalid target.');
    await play(io, state, () => hunterShoot(state, hunterId, targetId));
    return { ok: true, phase: state.phase };
  });
}

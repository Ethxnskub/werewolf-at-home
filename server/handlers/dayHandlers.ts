import {
  castVote,
  endDay,
  extendDay,
  nominate,
  offerSacrifice,
  pauseDay,
  resolveVote,
  secondNomination,
  voteToEndDay,
} from '../game/engine.js';
import type { GameState } from '../game/types.js';
import { stageSnapshot } from '../store.js';
import { asString, commitState, play, reject, type HandlerContext } from './context.js';

function requireDay(state: GameState): void {
  if (state.phase !== 'DAY' && state.phase !== 'VOTING') reject('Day is not active.');
}

export function registerDayHandlers({ io, moderator, player }: HandlerContext): void {
  player('nomination.make', async ({ loadGame, playerId, data }) => {
    const state = await loadGame();
    if (state.phase !== 'DAY') reject('Nominations only happen during the day.');
    const nomineeId = asString(data.nomineeId) || reject('A nominee is required.');
    await play(io, state, () => nominate(state, playerId, nomineeId));
  });

  player('nomination.second', async ({ loadGame, playerId }) => {
    const state = await loadGame();
    // Someone else was a moment faster, and the vote this player asked for is open.
    if (state.phase === 'VOTING' && state.day?.nomination?.status === 'voting') return { ok: true, phase: state.phase };
    if (state.phase !== 'DAY') reject('There is no nomination to second.');
    await play(io, state, () => secondNomination(state, playerId));
    return { ok: true, phase: state.phase };
  });

  player('vote.cast', async ({ loadGame, playerId, data: { choice } }) => {
    const state = await loadGame();
    if (state.phase !== 'VOTING') reject('Voting is not open.');
    if (choice !== 'live' && choice !== 'die') return reject('Choose live or die.');
    const { resolved } = await play(io, state, () => castVote(state, playerId, choice));
    return { ok: true, resolved: Boolean(resolved) };
  });

  player('vote.sacrifice', async ({ loadGame, playerId, data }) => {
    const state = await loadGame();
    const result = offerSacrifice(state, playerId, data.offered === true);
    if (!result.ok) reject(result.error ?? 'Offer rejected.');
    await commitState(io, state);
  });

  moderator('vote.resolve', async ({ loadGame, data }) => {
    const state = await loadGame();
    // The last vote came in just before, and that counted them.
    if (state.phase !== 'VOTING') return { ok: true, phase: state.phase };
    await play(io, state, () => resolveVote(state, { martyrSacrifice: data.martyrSacrifice === true }));
    return { ok: true, phase: state.phase };
  });

  moderator('day.pause', async ({ loadGame, data: { paused } }) => {
    const state = await loadGame();
    requireDay(state);
    if (typeof paused !== 'boolean') return reject('A paused value is required.');
    await play(io, state, () => pauseDay(state, paused));
    return { ok: true, paused };
  });

  moderator('day.extend', async ({ loadGame, data: { ms } }) => {
    const state = await loadGame();
    requireDay(state);
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return reject('A positive duration is required.');
    await play(io, state, () => extendDay(state, ms));
  });

  player('day.voteEnd', async ({ loadGame, playerId, data }) => {
    const state = await loadGame();
    // Undo should return to the day itself, not step through single votes.
    const result = voteToEndDay(state, playerId, data.end === true, () => stageSnapshot(state));
    if (!result.ok) reject(result.error ?? 'Vote rejected.');
    await commitState(io, state);
    return { ok: true, phase: state.phase };
  });

  moderator('day.end', async ({ loadGame }) => {
    const state = await loadGame();
    requireDay(state);
    await play(io, state, () => endDay(state));
    return { ok: true, phase: state.phase };
  });
}

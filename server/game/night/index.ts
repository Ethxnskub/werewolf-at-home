import { applyDeaths, type DeathCause } from '../deaths.js';
import { addLog, awakeIn, choiceOf, choicesOf, currentStep, isTurnOver, playerById } from '../helpers.js';
import { DONE, refuse, type Outcome } from '../outcome.js';
import { checkWinAndEnd, makeDayState, startDay } from '../phases.js';
import type { GameState, NightResult, NightState } from '../types.js';
import { countPackVotes } from './actions.js';
import { resolveNight } from './resolve.js';
import { NOTES } from './scripts.js';

export { submitNightAction } from './actions.js';

/** Closes the step that is open and wakes the next role, or opens the dawn review after the last one. */
export function advanceNightStep(state: GameState): void {
  const { night } = state;
  if (state.phase !== 'NIGHT' || !night) return;
  const step = currentStep(night);
  if (step) {
    if (step.status === 'waiting') {
      const actorIds = awakeIn(state, step).filter((id) => !choiceOf(night, step, id));
      // A pack that chose without agreeing is not skipped: most votes decide.
      const isTorn = step.kind === 'pack' && actorIds.length === 0;
      if (!step.noteOnly && !step.meta?.identify && !isTorn) {
        addLog(state, 'night.skipped', { roleKey: step.roleKey, kind: step.kind, actorIds });
      }
      step.status = isTorn ? 'done' : 'skipped';
      // "Never twice in a row" starts anew after a night without a guard.
      if (step.kind === 'bodyguard') for (const id of step.actorIds) delete playerById(state, id)?.flags.bodyguardLastTarget;
    }
    const last = night.steps.length - 1;
    night.currentIndex += 1;
    // Notes and turns without anyone left need nobody to wake up, but the night always stops at its last step.
    while (night.currentIndex <= last) {
      const next = night.steps[night.currentIndex]!;
      if (!next.noteOnly && next.status === 'waiting' && isTurnOver(state, next)) next.status = 'done';
      if (night.currentIndex === last || (next.status !== 'done' && !next.noteOnly)) break;
      night.currentIndex += 1;
    }
    countPackVotes(state);
  }
  night.openedAt = Date.now();
  night.doneAt = null;
  if (!currentStep(night)) reviewNight(state, night);
}

function reviewNight(state: GameState, night: NightState): void {
  const result = resolveNight(state, night);
  // Tried out on a copy, so the review also lists lovers and the Mad Bomber's neighbours.
  result.deaths = applyDeaths(structuredClone(state), result.deaths, { source: 'night' }).deaths;
  state.phase = 'DAWN_REVIEW';
  state.sceneAt = Date.now();
  night.resolved = result;
  night.confirmed = false;
  addLog(state, 'night.review', { deaths: result.deaths, attacks: result.attacks });
}

/** The moderator corrects who dies before confirming the night. */
export function setNightDeaths(state: GameState, deathIds: string[]): Outcome {
  if (state.phase !== 'DAWN_REVIEW' || !state.night?.resolved || state.night.confirmed) return refuse('Night review is not open.');
  const deaths = [...new Set(deathIds)].filter((id) => playerById(state, id)?.alive);
  state.night.resolved.deaths = deaths;
  addLog(state, 'night.review.edit', { deaths });
  return DONE;
}

function attackersOf(night: NightState, attack: { targetId: string; source: string }): string[] {
  const kind = attack.source === 'werewolf' ? 'pack' : attack.source;
  return Object.values(night.actions)
    .filter(
      (action) =>
        action.kind === kind &&
        action.choice !== 'skip' &&
        (action.targetId === attack.targetId || action.targetIds?.includes(attack.targetId)),
    )
    .map((action) => action.actorId);
}

/** Null for someone whom another death drags along: `applyDeaths` knows why. */
function causeOfDeath(state: GameState, night: NightState, result: NightResult, id: string): DeathCause | null {
  const attack = result.attacks.find((entry) => entry.targetId === id && !entry.blockedBy);
  if (attack) return { cause: attack.source, byIds: attackersOf(night, attack) };
  return state.round === 1 && playerById(state, id)?.role === 'ghost' ? { cause: 'ghost', byIds: [] } : null;
}

/** Makes the reviewed night final and opens the day. */
export function confirmNight(state: GameState): Outcome {
  const { night } = state;
  const result = night?.resolved;
  if (state.phase !== 'DAWN_REVIEW' || !night || !result) return refuse('No night review is ready.');
  if (night.confirmed) return refuse('Wait for the Hunter’s shot first.');

  state.packBlockedNextNight = false;
  state.packVictimsNextNight = 1;
  state.alphaConvertAvailable = false;
  for (const attack of result.attacks) {
    if (!attack.blockedBy || attack.blockedBy === 'already_dead' || result.deaths.includes(attack.targetId)) continue;
    addLog(state, 'attack.blocked', {
      targetId: attack.targetId,
      source: attack.source,
      byIds: attackersOf(night, attack),
      blockedBy: attack.blockedBy,
      convertedTo: attack.convertedTo ?? null,
    });
  }

  const outcome = applyDeaths(state, result.deaths, {
    source: 'night',
    causes: new Map(
      result.deaths.flatMap((id) => {
        const cause = causeOfDeath(state, night, result, id);
        return cause ? [[id, cause] as const] : [];
      }),
    ),
  });
  result.deaths = outcome.deaths;
  result.changes.push(...outcome.changes);
  const killedDiseased = result.attacks.some(({ source, blockedBy, targetId }) => {
    const target = playerById(state, targetId);
    const diseased = target?.originalRole === 'diseased' || target?.role === 'diseased';
    return source === 'werewolf' && !blockedBy && diseased && outcome.deaths.includes(targetId);
  });
  if (killedDiseased) {
    state.packBlockedNextNight = true;
    result.notes.push(NOTES.packBlockedNext);
  }
  night.confirmed = true;
  addLog(state, 'night.confirm', { deaths: outcome.deaths });

  const twoEliminations = night.steps.some(
    (step) => step.kind === 'troublemaker' && choicesOf(night, step).some(({ choice }) => choice === 'use'),
  );
  if (outcome.pendingHunter) {
    // The day waits for the Hunter's shot.
    state.day = { ...makeDayState(state, twoEliminations), paused: true };
  } else if (!checkWinAndEnd(state)) {
    startDay(state, twoEliminations);
  }
  return DONE;
}

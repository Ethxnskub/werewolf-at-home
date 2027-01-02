import { addLog, awakeIn, choiceOf, currentStep, dropChoice, isTurnOver, isWolf, keepChoice, playerById, targetsIn } from '../helpers.js';
import { DONE, refuse, type Outcome } from '../outcome.js';
import type { GamePlayer, GameState, NightAction, NightState, NightStep, PlayerFlags, StepKind } from '../types.js';
import { inspectNight } from './inspect.js';

/** What a player sends. The step knows who they are. */
export type NightChoice = Omit<NightAction, 'actorId'>;

/** Everything needed to judge one choice. `blank` is the action before the choice is filled in. */
interface Turn {
  state: GameState;
  night: NightState;
  step: NightStep;
  actor: GamePlayer;
  choice: NightChoice;
  /** The chosen players, each once. */
  targetIds: string[];
  blank: NightAction;
}

const isLegal = ({ state, step }: Turn, id: string | null | undefined): id is string => Boolean(id && targetsIn(state, step).includes(id));

function finish({ night, step }: Turn, action: NightAction): Outcome {
  keepChoice(night, action);
  step.status = 'done';
  return DONE;
}

/** Steps with several players are done once each of them has chosen, and the pack once it agrees. */
function updateStatus(state: GameState, step: NightStep): void {
  // Someone in the pack can change their mind, and then it is open again.
  step.status = isTurnOver(state, step) ? 'done' : 'waiting';
  if (step.kind === 'pack') countPackVotes(state);
}

function finishOnceAllChose({ state, night, step }: Turn, action: NightAction): Outcome {
  keepChoice(night, action);
  updateStatus(state, step);
  return DONE;
}

/**
 * Puts the open turn right after someone in it got another role. Whoever leaves the pack
 * takes their choice along. Once the turn is over, what the pack decided stands: the Witch
 * may already know the victim.
 */
export function updateTurnAfterRoleChange(state: GameState, player: GamePlayer): void {
  const { night } = state;
  const step = state.phase === 'NIGHT' ? currentStep(night) : null;
  if (!night || !step || step.noteOnly || !step.actorIds.includes(player.id)) return;
  if (step.kind === 'pack' && !isWolf(player.role)) dropChoice(night, step, player.id);
  updateStatus(state, step);
}

interface Potions {
  healUsed: keyof PlayerFlags & `${string}HealUsed`;
  killUsed: keyof PlayerFlags & `${string}KillUsed`;
  healGone: string;
  killGone: string;
}

const WITCH: Potions = {
  healUsed: 'witchHealUsed',
  killUsed: 'witchKillUsed',
  healGone: 'The Witch has already used her heal.',
  killGone: 'The Witch has already used her kill.',
};
const MAGICIAN: Potions = {
  healUsed: 'magicianHealUsed',
  killUsed: 'magicianKillUsed',
  healGone: 'The Magician has already used the heal.',
  killGone: 'The Magician has already used the kill.',
};

function mixPotions(turn: Turn, potions: Potions): Outcome {
  const { night, step, actor, choice, blank } = turn;
  const both = choice.choice === 'both';
  const heals = both || choice.choice === 'heal';
  const kills = both || choice.choice === 'kill';
  if (!heals && !kills) return refuse('Choose heal, kill or skip.');
  if (heals && actor.flags[potions.healUsed]) return refuse(potions.healGone);
  if (kills && actor.flags[potions.killUsed]) return refuse(potions.killGone);

  const attacked = night.packTargets[0] ?? null;
  const healed = (both ? choice.healTargetId : choice.targetId) ?? attacked;
  if (heals && !healed) return refuse('There is no pack target to heal tonight.');
  if (heals && !both && step.legalTargets.length > 0 && !isLegal(turn, healed) && healed !== attacked) {
    return refuse('Choose a legal heal target.');
  }
  if (kills && !isLegal(turn, choice.targetId)) return refuse('Choose a living player.');

  if (heals) actor.flags[potions.healUsed] = true;
  if (kills) actor.flags[potions.killUsed] = true;
  return finish(turn, {
    ...blank,
    targetId: kills ? choice.targetId : healed,
    ...(both && { healTargetId: healed }),
  });
}

function problemWithLetter(state: GameState, text: string): string | null {
  if (!text) return 'Write a short message first.';
  if (text.length > 140) return 'Keep the message under 140 characters.';
  const lower = text.toLowerCase();
  for (const player of state.players) {
    const name = player.name.trim().toLowerCase();
    if (name.length < 2) continue;
    if (lower.includes(name)) return `Do not include the name ${player.name}.`;
    if (new RegExp(`(^|[^a-zก-๙])${name.charAt(0)}([^a-zก-๙]|$)`, 'i').test(text)) {
      return 'Do not include a player initial.';
    }
  }
  return null;
}

function writeLetter(turn: Turn): Outcome {
  const text = (turn.choice.text ?? '').trim();
  const problem = problemWithLetter(turn.state, text);
  return problem ? refuse(problem) : finish(turn, { ...turn.blank, text });
}

function hunt(turn: Turn): Outcome {
  const { step, actor, choice, targetIds, blank } = turn;
  const most = step.meta?.packDouble ? 2 : 1;
  if (targetIds.length > most) return refuse(`Choose at most ${most} victim${most > 1 ? 's' : ''}.`);
  if (!targetIds.every((id) => isLegal(turn, id))) return refuse('The pack cannot choose a pack member.');
  const convert = choice.choice === 'convert';
  if (convert && !(step.meta?.alphaCanConvert && actor.role === 'alpha_wolf')) {
    return refuse('The Alpha Wolf cannot convert tonight.');
  }
  return finishOnceAllChose(turn, {
    ...blank,
    targetId: targetIds[0] ?? null,
    targetIds,
    choice: convert ? 'convert' : undefined,
  });
}

/** What a power leaves behind on the player who used it. */
const MARKS: Partial<Record<StepKind, (flags: PlayerFlags, targetId: string | undefined, targetIds: string[]) => void>> = {
  bodyguard: (flags, targetId) => (flags.bodyguardLastTarget = targetId),
  priest: (flags) => (flags.priestUsed = true),
  pi: (flags) => (flags.piUsed = true),
  spellcaster: (flags, targetId) => {
    if (targetId) flags.spellcasterUsedOn = [...(flags.spellcasterUsedOn ?? []), targetId];
  },
  hoodlum: (flags, _targetId, targetIds) => (flags.hoodlumChoices = targetIds),
  doppelganger: (flags, targetId) => (flags.doppelTarget = targetId),
  huntress: (flags) => (flags.huntressUsed = true),
};

/** Roles that may also choose nobody, so the message says so. */
const MAY_SKIP = new Set<StepKind>([
  'amulet',
  'priest',
  'pi',
  'bodyguard',
  'old_hag',
  'cult_leader',
  'spellcaster',
  'huntress',
  'revealer',
  'doppelganger',
]);

function chooseTargets(turn: Turn): Outcome {
  const { step, actor, choice, targetIds, blank } = turn;
  const { kind } = step;
  if (step.meta?.pickCount === 2) {
    if (targetIds.length !== 2) return refuse('Choose two different players.');
    if (!targetIds.every((id) => isLegal(turn, id))) return refuse('Choose legal living players.');
  } else {
    if (!choice.targetId && MAY_SKIP.has(kind)) return refuse('Choose a living player or skip.');
    if (!isLegal(turn, choice.targetId)) return refuse('Choose a legal living player.');
  }
  MARKS[kind]?.(actor.flags, choice.targetId ?? undefined, targetIds);
  return finish(
    turn,
    kind === 'amulet'
      ? { ...blank, choice: 'pass', targetId: choice.targetId }
      : { ...blank, targetId: targetIds[0] ?? choice.targetId ?? null, targetIds },
  );
}

function choose(turn: Turn): Outcome {
  const { step, actor, choice, blank } = turn;
  if (choice.choice === 'skip') {
    return step.kind === 'pack' ? finishOnceAllChose(turn, blank) : finish(turn, blank);
  }
  if (step.meta?.identify) return finishOnceAllChose(turn, { ...blank, choice: 'identify' });
  switch (step.kind) {
    case 'witch':
      return mixPotions(turn, WITCH);
    case 'magician':
      return mixPotions(turn, MAGICIAN);
    case 'troublemaker':
      actor.flags.troublemakerUsed = true;
      return finish(turn, { ...blank, choice: 'use' });
    case 'ghost':
      return writeLetter(turn);
    case 'drunk':
      step.status = 'done';
      return DONE;
    case 'pack':
      return hunt(turn);
    default:
      return chooseTargets(turn);
  }
}

function startTurn(state: GameState, actorId: string, choice: NightChoice): Turn | Outcome {
  if (state.phase !== 'NIGHT' || !state.night) return refuse('It is not night.');
  const { night } = state;
  const step = currentStep(night);
  if (!step) return refuse('There is no active night step.');
  if (!awakeIn(state, step).includes(actorId)) return refuse('You are not awake for this step.');
  const actor = playerById(state, actorId);
  if (!actor) return refuse('Unknown player.');
  // The pack may choose again until its turn is over, so that it can come to an agreement.
  if (step.kind !== 'pack' && choiceOf(night, step, actorId)) return refuse('You already acted this step.');
  const requested = choice.targetIds?.filter(Boolean) ?? (choice.targetId ? [choice.targetId] : []);
  return {
    state,
    night,
    step,
    actor,
    choice,
    targetIds: [...new Set(requested)],
    blank: { actorId, kind: step.kind, targetId: null, targetIds: [], choice: choice.choice, text: choice.text },
  };
}

/** The Amulet changes hands at once, so it guards its new holder the same night. */
function passAmulet(state: GameState, action: NightAction | undefined): void {
  const holder = playerById(state, action?.targetId);
  if (!state.amulet || action?.choice !== 'pass' || !holder?.alive) return;
  state.amulet.holderId = holder.id;
  if (!state.amulet.previousHolders.includes(holder.id)) state.amulet.previousHolders.push(holder.id);
}

export function submitNightAction(state: GameState, actorId: string, choice: NightChoice): Outcome {
  const turn = startTurn(state, actorId, choice);
  if ('ok' in turn) return turn;
  const { night, step, actor } = turn;
  const result = choose(turn);
  if (!result.ok) return result;
  const action = choiceOf(night, step, actorId);
  if (step.kind === 'amulet') passAmulet(state, action);

  // A Seer learns the answer right away, not at dawn.
  const answer = inspectNight(state, night).find((entry) => entry.actorId === actorId);
  if (answer) night.privateResults = { ...(night.privateResults ?? {}), [actorId]: answer };
  const known = night.privateResults?.[actorId];
  addLog(state, 'night.action', {
    actorId,
    role: actor.role,
    kind: step.kind,
    choice: action?.choice ?? null,
    targetIds: action?.targetIds?.length ? action.targetIds : action?.targetId ? [action.targetId] : [],
    healTargetId: action?.healTargetId ?? null,
    text: action?.text ?? null,
    resultEn: known?.resultEn ?? null,
    resultTh: known?.resultTh ?? null,
  });
  return DONE;
}

/**
 * Works out whom the pack attacks: the players most of its members chose. In a tie
 * whoever chose first decides.
 */
export function countPackVotes(state: GameState): string[] {
  const { night } = state;
  if (!night) return [];
  const votes = new Map<string, number>();
  const choices = Object.values(night.actions).filter(({ kind }) => kind === 'pack');
  // Someone who went out during the turn has no say any more, unless nobody else has chosen.
  const ofLiving = choices.filter(({ actorId }) => playerById(state, actorId)?.alive);
  for (const action of ofLiving.length > 0 ? ofLiving : choices) {
    if (action.choice === 'skip' || action.choice === 'identify') continue;
    const chosen = action.targetIds?.length ? action.targetIds : action.targetId ? [action.targetId] : [];
    for (const id of chosen) votes.set(id, (votes.get(id) ?? 0) + 1);
  }
  const most = night.steps.find((step) => step.kind === 'pack')?.meta?.packDouble ? 2 : 1;
  night.packTargets = [...votes]
    .sort(([, a], [, b]) => b - a)
    .slice(0, most)
    .map(([id]) => id);
  const alpha = state.players.find((player) => player.role === 'alpha_wolf' && player.alive);
  night.alphaConvert = Boolean(alpha && choiceOf(night, { kind: 'pack' }, alpha.id)?.choice === 'convert');
  return night.packTargets;
}

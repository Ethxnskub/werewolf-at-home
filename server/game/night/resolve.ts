import { ROLE_DEFINITIONS } from '../../../shared/roles.js';
import { addLog, choicesOf, isWolf, playerById } from '../helpers.js';
import type { GamePlayer, GameState, NightAction, NightResult, NightState, StepKind } from '../types.js';
import { countPackVotes } from './actions.js';
import { inspectNight } from './inspect.js';
import { NOTES } from './scripts.js';

interface Attack {
  targetId: string;
  source: string;
}

function actionsOf(night: NightState, kind: StepKind): NightAction[] {
  const step = night.steps.find((entry) => entry.kind === kind);
  return step ? choicesOf(night, step) : [];
}

/** The choice of a role that only one player has, unless they passed. */
function actionOf(night: NightState, kind: StepKind): NightAction | undefined {
  const action = actionsOf(night, kind)[0];
  return action?.choice === 'skip' ? undefined : action;
}

const heals = (action: NightAction | undefined) => action?.choice === 'heal' || action?.choice === 'both';
const kills = (action: NightAction | undefined) => action?.choice === 'kill' || action?.choice === 'both';

/** Who is safe tonight, and thanks to whom. The first protection counts. */
function protections(state: GameState, night: NightState): Map<string, string> {
  const safe = new Map<string, string>();
  const protect = (targetId: string | null | undefined, by: string) => {
    if (targetId && !safe.has(targetId)) safe.set(targetId, by);
  };
  protect(actionOf(night, 'bodyguard')?.targetId, 'bodyguard');
  for (const healer of ['witch', 'magician'] as const) {
    const action = actionOf(night, healer);
    if (heals(action)) protect(action?.healTargetId ?? action?.targetId ?? night.packTargets[0], healer);
  }
  // A blessing holds until it is needed, so it comes last.
  const blessing = actionOf(night, 'priest');
  const blessed = playerById(state, blessing?.targetId);
  if (blessed) blessed.flags.blessed = true;
  const priest = playerById(state, blessing?.actorId);
  if (priest) priest.flags.priestUsed = true;
  for (const player of state.players) if (player.flags.blessed) protect(player.id, 'priest');
  return safe;
}

/** The victim most Vampires marked dies during the coming day. */
function markVampireVictim(state: GameState, night: NightState, result: NightResult): void {
  const marks = actionsOf(night, 'vampire').filter(({ targetId, choice }) => targetId && choice !== 'skip' && choice !== 'identify');
  const counts = new Map<string, number>();
  for (const { targetId } of marks) counts.set(targetId!, (counts.get(targetId!) ?? 0) + 1);
  const [top] = [...counts].sort(([, a], [, b]) => b - a);
  if (!top) return;
  const [targetId] = top;
  state.pendingVampireKill = {
    targetId,
    round: state.round,
    byIds: marks.filter((mark) => mark.targetId === targetId).map((mark) => mark.actorId),
  };
  result.notes.push(NOTES.vampireVictim);
}

/** Every attack of the night, in the order they are settled. */
function attacks(state: GameState, night: NightState, packTargets: string[], result: NightResult): Attack[] {
  const list: Attack[] = [];
  const attack = (targetId: string, source: string) => list.push({ targetId, source });

  if (state.packBlockedNextNight) result.notes.push(NOTES.packBlocked);
  else if (state.round > 1) packTargets.forEach((id) => attack(id, 'werewolf'));
  if (state.round > 1) markVampireVictim(state, night, result);

  const shot = actionOf(night, 'huntress');
  if (shot?.targetId) attack(shot.targetId, 'huntress');
  for (const poisoner of ['witch', 'magician'] as const) {
    const action = actionOf(night, poisoner);
    const target = kills(action) ? playerById(state, action?.targetId) : undefined;
    if (target?.alive) attack(target.id, poisoner);
  }
  const reveal = actionOf(night, 'revealer');
  if (reveal?.targetId) {
    const target = playerById(state, reveal.targetId);
    if (target && isWolf(target.role)) attack(target.id, 'revealer');
    else attack(reveal.actorId, 'revealer_backfire');
  }
  const oldMan = state.players.find((player) => player.alive && player.role === 'old_man' && !player.flags.oldManTriggered);
  const wolves = state.players.filter((player) => player.alive && isWolf(player.role));
  if (oldMan && state.round >= wolves.length + 1) {
    oldMan.flags.oldManTriggered = true;
    attack(oldMan.id, 'old_man');
  }
  for (const player of state.players) {
    if (player.alive && player.role === 'tough_guy' && player.flags.delayedDeathRound === state.round) {
      attack(player.id, 'tough_guy_delayed');
    }
  }
  return list;
}

type Effect = (context: { state: GameState; action: NightAction; target: GamePlayer | undefined; result: NightResult }) => void;

/** What a step changes besides deaths and protection. */
const EFFECTS: Partial<Record<StepKind, Effect>> = {
  spellcaster: ({ state, target, result }) => {
    if (!target?.alive) return;
    target.flags.silencedRound = state.round;
    result.notes.push(NOTES.silenced(target.name));
  },
  old_hag: ({ state, target, result }) => {
    if (!target?.alive) return;
    target.flags.banishedRound = state.round;
    result.notes.push(NOTES.sentAway(target.name));
  },
  troublemaker: ({ action, result }) => {
    if (action.choice === 'use') result.notes.push(NOTES.twoEliminations);
  },
  doppelganger: ({ action, result }) => {
    if (action.targetId) result.notes.push(NOTES.doppelganger);
  },
  cupid: ({ state, action, result }) => {
    const [first, second] = (action.targetIds ?? []).map((id) => playerById(state, id));
    if (!first?.alive || !second?.alive || first.id === second.id) return;
    state.lovers = [first.id, second.id];
    first.flags.lovers = [first.id, second.id];
    second.flags.lovers = [first.id, second.id];
    result.notes.push(NOTES.lovers(first.name, second.name));
  },
  cult_leader: ({ state, target, result }) => {
    if (!target?.alive || state.cultMembers.includes(target.id) || target.role === 'cult_leader') return;
    state.cultMembers.push(target.id);
    target.flags.cultMember = true;
    target.flags.cultJoinedRound = state.round;
    result.notes.push(NOTES.joinedCult(target.name));
  },
  ghost: ({ state, action, result }) => {
    const ghost = playerById(state, action.actorId);
    if (!action.text || !ghost) return;
    ghost.flags.ghostLetter = action.text;
    ghost.flags.ghostLetters = [...(ghost.flags.ghostLetters ?? []), action.text];
    result.notes.push(NOTES.ghostLetter(action.text));
  },
};

function applyEffects(state: GameState, night: NightState, result: NightResult): void {
  for (const step of night.steps) {
    const [action] = choicesOf(night, step);
    if (action) EFFECTS[step.kind]?.({ state, action, target: playerById(state, action.targetId), result });
  }
}

interface Defences {
  amuletHolderId: string | null;
  protectedBy: Map<string, string>;
  /** Set when the Alpha Wolf turns the first victim instead of killing them. */
  turning: { alpha: GamePlayer; targetId: string } | null;
}

/** How an attack was survived. `by` is who gets the credit when that is not the same. */
interface Survival {
  blockedBy: string;
  by?: string;
  convertedTo?: string;
  delayed?: boolean;
}

function changeRole(state: GameState, target: GamePlayer, to: string, reason: string, result: NightResult): void {
  const change = { playerId: target.id, from: target.role, to, reason };
  target.role = to;
  result.changes.push(change);
  addLog(state, 'role.change', { ...change });
}

/** Returns how the target survives, or null when they die. */
function survive(state: GameState, { source }: Attack, target: GamePlayer, defences: Defences, result: NightResult): Survival | null {
  const byPack = source === 'werewolf';
  if (target.id === defences.amuletHolderId) return { blockedBy: 'amulet' };
  if (byPack && target.role === 'vampire') return { blockedBy: 'vampire' };
  const guard = defences.protectedBy.get(target.id);
  if (guard === 'priest') target.flags.blessed = false;
  if (guard) return { blockedBy: guard };
  const { turning } = defences;
  if (byPack && turning?.targetId === target.id && !isWolf(target.role)) {
    turning.alpha.flags.alphaPowerUsed = true;
    turning.alpha.flags.alphaConvertRound = state.round;
    state.alphaConvertAvailable = false;
    changeRole(state, target, 'werewolf', 'alpha_wolf', result);
    return { blockedBy: 'alpha_convert', by: 'alpha_wolf', convertedTo: 'werewolf' };
  }
  if (byPack && target.role === 'cursed') {
    target.flags.cursedConverted = true;
    changeRole(state, target, 'werewolf', 'cursed', result);
    return { blockedBy: 'cursed', convertedTo: 'werewolf' };
  }
  if (byPack && target.role === 'tough_guy') {
    target.flags.delayedDeathRound = state.round + 1;
    return { blockedBy: 'tough_guy', delayed: true };
  }
  return null;
}

/** The Amulet breaks when it saves someone, unless it was passed on tonight. */
function breakAmulet(state: GameState, night: NightState): void {
  if (!state.amulet || state.amulet.destroyed) return;
  if (actionOf(night, 'amulet')?.choice === 'pass') return;
  state.amulet.destroyed = true;
  state.amulet.attacked = true;
  addLog(state, 'amulet.destroyed', { holderId: state.amulet.holderId });
}

/** On the third night the Drunk sobers up as a village role nobody was dealt. */
function soberUp(state: GameState): void {
  if (state.round !== 3) return;
  const unsuitable = ['drunk', 'lycan', 'cupid', 'doppelganger', 'troublemaker', 'old_man', 'ghost'];
  for (const player of state.players) {
    if (player.role !== 'drunk' || player.flags.drunkRevealed) continue;
    const dealt = new Set(state.players.map((entry) => entry.originalRole));
    const free = ROLE_DEFINITIONS.filter(
      ({ key, team, wake }) => team === 'village' && wake !== 'on_death' && !unsuitable.includes(key) && !dealt.has(key),
    );
    player.role = free[Math.floor(Math.random() * free.length)]?.key ?? 'villager';
    player.flags.drunkRevealed = true;
    addLog(state, 'role.drunk', { playerId: player.id, role: player.role });
  }
}

/** Plays out everything that was chosen tonight. Nobody dies until the moderator confirms it. */
export function resolveNight(state: GameState, night: NightState): NightResult {
  const result: NightResult = { attacks: [], deaths: [], saved: [], changes: [], notes: [], inspected: [] };
  const packTargets = countPackVotes(state);
  const alpha = state.players.find((player) => player.alive && player.role === 'alpha_wolf' && !player.flags.alphaPowerUsed);
  const defences: Defences = {
    protectedBy: protections(state, night),
    amuletHolderId: state.amulet && !state.amulet.destroyed ? state.amulet.holderId : null,
    turning: night.alphaConvert && alpha && packTargets[0] ? { alpha, targetId: packTargets[0] } : null,
  };
  const ghost = state.round === 1 ? state.players.find((player) => player.alive && player.role === 'ghost') : undefined;
  const incoming = attacks(state, night, packTargets, result);
  applyEffects(state, night, result);

  const dying = new Set<string>();
  for (const attack of incoming) {
    const target = playerById(state, attack.targetId);
    if (!target?.alive) continue;
    if (dying.has(target.id)) {
      result.attacks.push({ ...attack, blockedBy: 'already_dead' });
      continue;
    }
    const survival = survive(state, attack, target, defences, result);
    if (survival) {
      const { by, ...how } = survival;
      result.attacks.push({ ...attack, ...how });
      result.saved.push({ targetId: target.id, by: by ?? how.blockedBy });
    } else {
      result.attacks.push({ ...attack });
      dying.add(target.id);
    }
  }
  if (ghost && !dying.has(ghost.id)) {
    dying.add(ghost.id);
    result.notes.push(NOTES.ghostDies);
  }
  if (result.saved.some((entry) => entry.by === 'amulet')) breakAmulet(state, night);
  soberUp(state);
  result.inspected = inspectNight(state, night);
  result.deaths = [...dying];
  return result;
}

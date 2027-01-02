import { roleDefinition } from '../../shared/roles.js';
import type { GamePlayer, GameState, NightAction, NightState, NightStep, Nomination } from './types.js';

const WOLVES = new Set(['werewolf', 'wolf_cub', 'lone_wolf', 'teenage_werewolf', 'alpha_wolf']);

/** A real member of the pack, not someone who only looks or helps like one. */
export function isWolf(role: string): boolean {
  return WOLVES.has(role);
}

export function isVampire(role: string): boolean {
  return role === 'vampire';
}

/** The side a player counts for when two players are compared. */
export function sideOf(player: GamePlayer): string {
  if (isWolf(player.role) || player.role === 'minion' || player.role === 'sorcerer' || player.flags.cursedConverted) return 'wolf';
  if (isVampire(player.role)) return 'vampire';
  return roleDefinition(player.role)?.team === 'village' ? 'village' : player.role;
}

/** A game without a moderator, who may be one of the players. */
export function isAutomatic({ settings, phase }: GameState): boolean {
  return Boolean(settings.auto) && phase !== 'LOBBY' && phase !== 'ENDED';
}

export function playerById(state: GameState, id: string | null | undefined): GamePlayer | undefined {
  if (!id) return undefined;
  return state.players.find((player) => player.id === id);
}

export function alivePlayers(state: GameState): GamePlayer[] {
  return state.players.filter((player) => player.alive);
}

export function isBanished(state: GameState, player: GamePlayer): boolean {
  return player.flags.banishedRound === state.round;
}

export function isSilenced(state: GameState, player: GamePlayer): boolean {
  return player.flags.silencedRound === state.round;
}

export function canVoteToday(state: GameState, player: GamePlayer): boolean {
  return player.alive && !isBanished(state, player);
}

export function voteWeight(player: GamePlayer): number {
  return player.role === 'mayor' ? 2 : 1;
}

/**
 * How a vote stands. Once it is closed this is the result itself, because whoever
 * was voted out would be missing from a new count. A Mayor's second vote shows in
 * the result, and before that only to those who ask for `weight`.
 */
export function tallyOf(
  state: GameState,
  { votes, result }: Nomination,
  weight: (player: GamePlayer) => number = () => 1,
): { live: number; die: number; total: number } {
  if (result) return { live: result.live, die: result.die, total: result.totalVotes };
  const voters = state.players.filter((player) => canVoteToday(state, player));
  const count = (who: GamePlayer[]) => who.reduce((sum, player) => sum + weight(player), 0);
  const cast = (choice: string) => count(voters.filter((player) => votes[player.id] === choice));
  return { live: cast('live'), die: cast('die'), total: count(voters) };
}

export function canSpeakToday(state: GameState, player: GamePlayer): boolean {
  return player.alive && !isBanished(state, player) && !isSilenced(state, player);
}

export function seatOrder(state: GameState): GamePlayer[] {
  return [...state.players].sort((a, b) => a.seatNo - b.seatNo);
}

/** The first living player on each side. Only one when both sides lead to the same player. */
export function nearestLivingNeighbors(state: GameState, playerId: string): string[] {
  const seats = seatOrder(state);
  const index = seats.findIndex((player) => player.id === playerId);
  if (index === -1) return [];
  const clockwise = [...seats.slice(index + 1), ...seats.slice(0, index)];
  const found = [[...clockwise].reverse(), clockwise].flatMap((side) => side.find((player) => player.alive)?.id ?? []);
  return [...new Set(found)];
}

export function currentStep(night: NightState | null): NightStep | null {
  return night?.steps[night.currentIndex] ?? null;
}

/** What a player chose in one turn. Whoever holds the Amulet has two: that one, and their role's own. */
export function choiceOf(night: NightState, { kind }: { kind: string }, actorId: string): NightAction | undefined {
  return Object.values(night.actions).find((action) => action.kind === kind && action.actorId === actorId);
}

/** Everything chosen in one turn so far, in the order its players were called. */
export function choicesOf(night: NightState, step: NightStep): NightAction[] {
  return step.actorIds.flatMap((id) => choiceOf(night, step, id) ?? []);
}

/** Whether a player still is what a turn calls for. The Amulet goes by who holds it, not by a role. */
function isCalledFor({ role }: GamePlayer, kind: NightStep['kind']): boolean {
  return kind === 'pack' ? isWolf(role) : kind === 'amulet' || role === kind;
}

/**
 * Who is awake in a turn. Someone who died, left or got another role since nightfall is not;
 * the Ghost writes from beyond. A turn that is over keeps those who had it then.
 */
export function awakeIn(state: GameState, step: NightStep): string[] {
  const { night } = state;
  const isOver = night?.steps.slice(0, night.currentIndex).includes(step);
  return step.actorIds.filter((id) => {
    const player = playerById(state, id);
    return player && (player.alive || step.kind === 'ghost') && (isOver || (!player.left && isCalledFor(player, step.kind)));
  });
}

/** Whom a turn can still choose. The list was made at nightfall, and players may have gone since. */
export function targetsIn(state: GameState, step: NightStep): string[] {
  return step.legalTargets.filter((id) => playerById(state, id)?.alive);
}

function hasEveryoneChosen(state: GameState, step: NightStep): boolean {
  return awakeIn(state, step).every((id) => choiceOf(state.night!, step, id));
}

/** Whether everyone who has chosen wants the same victims. Always true where nobody has to agree. */
function isOfOneMind(state: GameState, step: NightStep): boolean {
  if (step.kind !== 'pack' || step.meta?.identify) return true;
  const wishes = awakeIn(state, step).flatMap((id) => choiceOf(state.night!, step, id) ?? []);
  return new Set(wishes.map(({ targetIds = [] }) => [...targetIds].sort().join())).size <= 1;
}

/** A turn is over once everyone in it has chosen. The pack also has to agree, or the moderator goes on without that. */
export function isTurnOver(state: GameState, step: NightStep): boolean {
  return hasEveryoneChosen(state, step) && isOfOneMind(state, step);
}

/** Keeps a choice. The pack may choose again, which replaces the first but keeps its place. */
export function keepChoice(night: NightState, action: NightAction): void {
  const earlier = choiceOf(night, action, action.actorId);
  const key = Object.keys(night.actions).find((id) => night.actions[id] === earlier) ?? `${action.kind}:${action.actorId}`;
  night.actions[key] = action;
}

/** Takes a choice back, as if it had never been made. */
export function dropChoice(night: NightState, turn: { kind: string }, actorId: string): void {
  const dropped = choiceOf(night, turn, actorId);
  night.actions = Object.fromEntries(Object.entries(night.actions).filter(([, action]) => action !== dropped));
}

export function addLog(state: GameState, type: string, detail: Record<string, unknown>): void {
  state.log.push({
    id: crypto.randomUUID(),
    at: Date.now(),
    type,
    detail,
  });
}

export function roleName(roleKey: string, language: 'en' | 'th'): string {
  return roleDefinition(roleKey)?.[language] ?? roleKey;
}

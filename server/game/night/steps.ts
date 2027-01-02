import { roleDefinition } from '../../../shared/roles.js';
import { alivePlayers, isVampire, isWolf } from '../helpers.js';
import type { GamePlayer, GameState, NightState, NightStep, PlayerFlags, StepKind } from '../types.js';
import { labelFor, scriptFor } from './scripts.js';

interface OrderEntry {
  kind: StepKind;
  /** On the first night these only open their eyes. */
  identifyFirstNight?: boolean;
  /** Set once the power is used up. */
  onceFlag?: keyof PlayerFlags;
  optional?: boolean;
  pickCount?: number;
  allowSelf?: boolean;
}

const FIRST_NIGHT: OrderEntry[] = [
  { kind: 'doppelganger' },
  { kind: 'cupid', pickCount: 2, allowSelf: true, optional: true },
  { kind: 'pack', identifyFirstNight: true },
  { kind: 'minion', identifyFirstNight: true },
  { kind: 'vampire', identifyFirstNight: true },
  { kind: 'mason', identifyFirstNight: true },
  { kind: 'priest', onceFlag: 'priestUsed', allowSelf: true, optional: true },
  { kind: 'seer' },
  { kind: 'mystic_seer' },
  { kind: 'aura_seer' },
  { kind: 'mentalist', pickCount: 2 },
  { kind: 'sorcerer' },
  { kind: 'pi', onceFlag: 'piUsed', optional: true },
  { kind: 'hoodlum', pickCount: 2 },
  { kind: 'spellcaster', allowSelf: true },
  { kind: 'old_hag', allowSelf: true },
  { kind: 'cult_leader' },
  { kind: 'troublemaker', onceFlag: 'troublemakerUsed', optional: true },
  { kind: 'ghost', identifyFirstNight: true, optional: true },
];

const LATER_NIGHTS: OrderEntry[] = [
  { kind: 'drunk', optional: true },
  { kind: 'priest', onceFlag: 'priestUsed', allowSelf: true, optional: true },
  { kind: 'bodyguard', allowSelf: true },
  { kind: 'pack' },
  { kind: 'vampire' },
  { kind: 'witch', optional: true },
  { kind: 'magician', optional: true },
  { kind: 'huntress', onceFlag: 'huntressUsed', optional: true },
  { kind: 'revealer', optional: true },
  { kind: 'seer' },
  { kind: 'mystic_seer' },
  { kind: 'aura_seer' },
  { kind: 'mentalist', pickCount: 2 },
  { kind: 'sorcerer' },
  { kind: 'pi', onceFlag: 'piUsed', optional: true },
  { kind: 'spellcaster', allowSelf: true },
  { kind: 'old_hag', allowSelf: true },
  { kind: 'cult_leader' },
  { kind: 'troublemaker', onceFlag: 'troublemakerUsed', optional: true },
  { kind: 'ghost', optional: true },
];

/** The Amulet never goes back to someone who has held it. */
const neverHeldAmulet = (state: GameState, { id }: GamePlayer) => !state.amulet?.previousHolders.includes(id);

/** Who wakes for a step. Empty when nobody does, and the step is left out. */
function actorsFor(state: GameState, { kind, onceFlag }: OrderEntry): GamePlayer[] {
  const alive = alivePlayers(state);
  switch (kind) {
    case 'amulet':
      // Nothing to decide once nobody is left to pass it to.
      return alive.some((player) => neverHeldAmulet(state, player)) ? alive.filter(({ id }) => id === state.amulet?.holderId) : [];
    case 'pack':
      return alive.filter((player) => isWolf(player.role));
    case 'vampire':
      return alive.filter((player) => isVampire(player.role));
    case 'ghost': {
      // Dies during the first night, and writes from the second on.
      const ghost = state.players.find((player) => player.role === 'ghost' && !player.left && player.alive === (state.round === 1));
      return ghost ? [ghost] : [];
    }
    case 'drunk': {
      const drunk = alive.find((player) => player.role === 'drunk' && !player.flags.drunkRevealed);
      return drunk && state.round === roleDefinition('drunk')?.wakeNight ? [drunk] : [];
    }
    case 'witch':
      return alive.filter(({ role, flags }) => role === kind && !(flags.witchHealUsed && flags.witchKillUsed));
    case 'magician':
      return alive.filter(({ role, flags }) => role === kind && !(flags.magicianHealUsed && flags.magicianKillUsed));
    default:
      return alive.filter(({ role, flags }) => role === kind && !(onceFlag && flags[onceFlag]));
  }
}

function legalTargets(state: GameState, { kind, allowSelf }: OrderEntry, actors: GamePlayer[]): string[] {
  const [actor] = actors;
  const isActor = (player: GamePlayer) => actors.some((entry) => entry.id === player.id);
  const allowed = (player: GamePlayer): boolean => {
    switch (kind) {
      case 'amulet':
        return neverHeldAmulet(state, player);
      case 'pack':
        return !isWolf(player.role);
      case 'vampire':
        return !isVampire(player.role);
      case 'bodyguard':
        return player.id !== actor?.flags.bodyguardLastTarget;
      case 'spellcaster':
        return !actor?.flags.spellcasterUsedOn?.includes(player.id);
      case 'cult_leader':
        return !isActor(player) && !state.cultMembers.includes(player.id) && player.role !== 'cult_leader';
      case 'ghost':
      case 'drunk':
      case 'minion':
      case 'mason':
        return false;
      default:
        return allowSelf || !isActor(player);
    }
  };
  return alivePlayers(state).filter(allowed).map((player) => player.id);
}

function makeStep(state: GameState, entry: OrderEntry, actors: GamePlayer[], index: number): NightStep {
  const { kind } = entry;
  const pack = kind === 'pack';
  const packBlocked = state.packBlockedNextNight;
  const packDouble = state.packVictimsNextNight > 1;
  const identify = Boolean(entry.identifyFirstNight && state.round === 1);
  const actorIds = actors.map((actor) => actor.id);
  const label = labelFor(kind);
  const script = scriptFor(kind, { round: state.round, packBlocked, packDouble });
  return {
    id: `${state.round}:${index}:${kind}`,
    roleKey: kind,
    kind,
    actorIds,
    labelEn: label.en,
    labelTh: label.th,
    scriptEn: script.en,
    scriptTh: script.th,
    legalTargets: identify ? [] : legalTargets(state, entry, actors),
    optional: Boolean(entry.optional || identify),
    status: 'waiting',
    meta: {
      pickCount: entry.pickCount ?? 1,
      identify,
      packDouble: pack && packDouble && !identify,
      alphaCanConvert:
        pack &&
        !identify &&
        state.alphaConvertAvailable &&
        actors.some((actor) => actor.role === 'alpha_wolf' && !actor.flags.alphaPowerUsed),
      packBlocked: pack && packBlocked,
      allyIds: pack || kind === 'vampire' ? [...actorIds] : undefined,
    },
    ...(kind === 'drunk' && { noteOnly: true }),
  };
}

/** Everyone who wakes this round, in the order the moderator calls them. */
export function buildNightState(state: GameState): NightState {
  const order = state.round === 1 ? [...FIRST_NIGHT] : [...LATER_NIGHTS];
  if (state.settings.amuletOn && state.amulet && !state.amulet.destroyed) order.unshift({ kind: 'amulet', optional: true });
  const steps: NightStep[] = [];
  for (const entry of order) {
    const actors = actorsFor(state, entry);
    if (actors.length > 0) steps.push(makeStep(state, entry, actors, steps.length));
  }
  return {
    steps,
    currentIndex: 0,
    actions: {},
    packTargets: [],
    alphaConvert: false,
    resolved: null,
    confirmed: false,
    openedAt: Date.now(),
  };
}

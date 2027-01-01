import { addLog, isWolf, nearestLivingNeighbors, playerById } from './helpers.js';
import type { DayDeath, GamePlayer, GameState, NightResult } from './types.js';

export interface DeathOutcome {
  deaths: string[];
  /** A Hunter died and may still shoot, so the game waits. */
  pendingHunter: boolean;
  changes: NightResult['changes'];
}

/** Why a player died and who did it, for the event log. */
export interface DeathCause {
  cause: string;
  byIds: string[];
}

interface DeathOptions {
  source: string;
  byDay?: boolean;
  byIds?: string[];
  causes?: Map<string, DeathCause>;
}

/** Takes these players out, with everyone their deaths drag along. */
export function applyDeaths(state: GameState, playerIds: string[], options: DeathOptions): DeathOutcome {
  const { source, byDay = false, byIds = [] } = options;
  const queue = [...playerIds];
  const causes = new Map(options.causes);
  const deaths: string[] = [];
  const changes: DeathOutcome['changes'] = [];
  const alsoKill = (id: string, cause: string, byId: string) => {
    if (!causes.has(id)) causes.set(id, { cause, byIds: [byId] });
    queue.push(id);
  };

  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    const player = playerById(state, id);
    if (!player?.alive) continue;
    const { role } = player;
    player.alive = false;
    player.flags.diedRound = state.round;
    player.flags.diedBy = source;
    deaths.push(id);
    addLog(state, 'player.died', {
      playerId: id,
      name: player.name,
      role,
      source,
      ...(causes.get(id) ?? { cause: source, byIds }),
    });

    if (role === 'tanner' && !state.extraWinners.includes('tanner')) {
      state.extraWinners.push('tanner');
      addLog(state, 'winner.extra', { winner: 'tanner' });
    }
    if (role === 'wolf_cub') state.packVictimsNextNight = 2;
    if (role === 'diseased' && source === 'werewolf') state.packBlockedNextNight = true;
    if (byDay && isWolf(role) && state.players.some((entry) => entry.alive && entry.role === 'alpha_wolf' && !entry.flags.alphaPowerUsed)) {
      state.alphaConvertAvailable = true;
    }
    changes.push(...inheritRoles(state, player));

    if (state.lovers?.includes(id)) {
      const loverId = state.lovers.find((entry) => entry !== id)!;
      if (playerById(state, loverId)?.alive) {
        addLog(state, 'lover.chain', { from: id, to: loverId });
        alsoKill(loverId, 'lover', id);
      }
    }
    if (role === 'mad_bomber' && !player.flags.madBomberResolved) {
      player.flags.madBomberResolved = true;
      const neighbors = nearestLivingNeighbors(state, id);
      addLog(state, 'bomber.chain', { playerId: id, neighbors });
      for (const neighborId of neighbors) alsoKill(neighborId, 'bomber', id);
    }
    if (role === 'hunter' && !player.flags.hunterUsed && !state.pendingHunterShot) {
      state.pendingHunterShot = { hunterId: id, source: byDay ? 'vote' : 'night', at: Date.now() };
    }
  }
  return { deaths, pendingHunter: Boolean(state.pendingHunterShot), changes };
}

/** An Apprentice takes over from the Seer, and a Doppelgänger becomes whoever they chose. */
function inheritRoles(state: GameState, dead: GamePlayer): DeathOutcome['changes'] {
  const changes: DeathOutcome['changes'] = [];
  const become = (player: GamePlayer, reason: string) => {
    const change = { playerId: player.id, from: player.role, to: dead.role, reason };
    player.role = dead.role;
    changes.push(change);
    addLog(state, 'role.change', { ...change });
  };
  const living = state.players.filter((player) => player.alive);
  const apprentice = dead.role === 'seer' ? living.find((player) => player.role === 'apprentice_seer') : undefined;
  if (apprentice) become(apprentice, 'seer_died');
  for (const player of living) {
    const copies = player.role === 'doppelganger' || player.originalRole === 'doppelganger';
    if (!copies || player.flags.doppelTarget !== dead.id || player.role === dead.role) continue;
    player.flags.doppelTarget = undefined;
    become(player, 'doppelganger');
  }
  return changes;
}

/** Announces a death in daylight to everyone. The first of `deaths` is the one it was about. */
export function announceDayDeath(
  state: GameState,
  deaths: string[],
  cause: DayDeath['cause'] = 'other',
  byId: string | null = null,
): void {
  const [playerId, ...alsoDied] = deaths;
  if (!playerId) return;
  const announced: DayDeath = { id: crypto.randomUUID(), at: Date.now(), round: state.round, cause, playerId, byId, alsoDied };
  state.dayDeaths = [...(state.dayDeaths ?? []), announced].slice(-8);
  state.sceneAt = announced.at;
}

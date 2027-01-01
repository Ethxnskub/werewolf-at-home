import { roleDefinition } from '../../shared/roles.js';
import type { AwardKey, AwardView } from '../../shared/views.js';
import type { GameState } from './types.js';

/** A tie between more people than this is not much of an award. */
const MAX_SHARED = 3;

function isEnemy(role: string | undefined): boolean {
  const team = roleDefinition(role ?? '')?.team;
  return team === 'wolf' || team === 'vampire';
}

class Tally {
  private counts = new Map<string, number>();

  add(id: unknown): void {
    if (typeof id === 'string' && id) this.counts.set(id, (this.counts.get(id) ?? 0) + 1);
  }

  has(id: string): boolean {
    return this.counts.has(id);
  }

  /** Whoever has the most, as long as that is at least `min`. */
  top(known: Set<string>, min: number): { playerIds: string[]; count: number } | null {
    const entries = [...this.counts].filter(([id]) => known.has(id));
    const count = Math.max(0, ...entries.map(([, n]) => n));
    const playerIds = entries.filter(([, n]) => n === count).map(([id]) => id);
    return count >= min && playerIds.length <= MAX_SHARED ? { playerIds, count } : null;
  }
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

/**
 * Titles for the end of the game, worked out from the event log. Roles are
 * replayed too, so a vote is judged by what the nominee was at that moment.
 */
export function gameAwards(state: GameState): AwardView[] {
  if (state.phase !== 'ENDED') return [];
  const known = new Set(state.players.map((player) => player.id));
  const roles = new Map(state.players.map((player) => [player.id, player.role]));
  for (const entry of [...state.log].reverse()) {
    const { playerId, from } = entry.detail;
    if ((entry.type === 'role.change' || entry.type === 'moderator.role') && typeof playerId === 'string') {
      roles.set(playerId, String(from));
    }
  }

  const detective = new Tally();
  const misled = new Tally();
  const accuser = new Tally();
  const suspect = new Tally();
  const guardian = new Tally();
  let firstOut: { round: number; source: unknown; ids: string[] } | null = null;
  let nomineeId = '';
  let votes = new Map<string, string>();
  let protectors = new Map<string, Array<{ actorId: string; targetIds: string[] }>>();

  for (const { type, detail } of state.log) {
    if (type === 'role.change' || type === 'moderator.role') {
      roles.set(String(detail.playerId), String(detail.to));
    } else if (type === 'night.begin') {
      // A Priest's blessing can save someone many nights later.
      protectors = new Map([...protectors].filter(([kind]) => kind === 'priest'));
    } else if (type === 'night.action') {
      const kind = String(detail.kind);
      const targetIds = [...strings(detail.targetIds), ...strings([detail.healTargetId])];
      const others = (protectors.get(kind) ?? []).filter((action) => action.actorId !== detail.actorId);
      protectors.set(kind, [...others, { actorId: String(detail.actorId), targetIds }]);
    } else if (type === 'attack.blocked') {
      const actions = protectors.get(String(detail.blockedBy)) ?? [];
      // A heal may be saved without a target; then the only one who could do it did it.
      const saver = actions.find((action) => action.targetIds.includes(String(detail.targetId))) ?? actions[0];
      guardian.add(saver?.actorId);
    } else if (type === 'nomination.make') {
      nomineeId = String(detail.nomineeId);
      votes = new Map();
      accuser.add(detail.actorId);
      suspect.add(nomineeId);
    } else if (type === 'vote.cast') {
      votes.set(String(detail.voterId), String(detail.choice));
    } else if (type === 'vote.result') {
      for (const [voterId, choice] of votes) {
        if (choice !== 'die' || voterId === nomineeId || isEnemy(roles.get(voterId))) continue;
        (isEnemy(roles.get(nomineeId)) ? detective : misled).add(voterId);
      }
    } else if (type === 'player.died' && detail.source !== 'moderator') {
      const id = String(detail.playerId);
      const round = state.players.find((player) => player.id === id)?.flags.diedRound ?? 0;
      // The Ghost always leaves on the first night, so that is no achievement.
      if (detail.cause === 'ghost') continue;
      firstOut ??= { round, source: detail.source, ids: [] };
      if (firstOut.round === round && firstOut.source === detail.source) firstOut.ids.push(id);
    }
  }

  const awards: AwardView[] = [];
  const give = (key: AwardKey, won: { playerIds: string[]; count: number } | null) => {
    if (won && won.playerIds.length > 0) awards.push({ key, ...won });
  };
  give('detective', detective.top(known, 1));
  const hidden = state.players.filter((player) => player.alive && isEnemy(player.role) && !suspect.has(player.id));
  give('disguise', hidden.length <= MAX_SHARED ? { playerIds: hidden.map((player) => player.id), count: 0 } : null);
  give('guardian', guardian.top(known, 1));
  give('suspect', suspect.top(known, 2));
  give('accuser', accuser.top(known, 2));
  give('misled', misled.top(known, 2));
  const lovers = state.lovers?.filter((id) => state.players.some((player) => player.id === id && player.alive)) ?? [];
  give('lovers', lovers.length === 2 ? { playerIds: lovers, count: 0 } : null);
  const out = [...new Set(firstOut?.ids ?? [])].filter((id) => known.has(id));
  give('first_out', out.length <= MAX_SHARED ? { playerIds: out, count: 0 } : null);
  return awards;
}

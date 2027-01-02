import { roleDefinition } from './roles.js';

export const MAX_LINEUP_NAME = 24;

/** A role setup that the moderator has given a name. */
export interface SavedLineup {
  name: string;
  counts: Record<string, number>;
}

/** Only roles that exist, each as often as allowed, for 5 to 20 players. Null for anything else. */
export function parseLineup(raw: unknown): SavedLineup | null {
  const { name, counts } = (raw ?? {}) as { name?: unknown; counts?: unknown };
  if (typeof name !== 'string' || !name.trim() || name.trim().length > MAX_LINEUP_NAME) return null;
  if (!counts || typeof counts !== 'object' || Array.isArray(counts)) return null;
  const chosen: Record<string, number> = {};
  for (const [key, count] of Object.entries(counts as Record<string, unknown>)) {
    const role = roleDefinition(key);
    if (!role || typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > role.maxCount) return null;
    if (count > 0) chosen[key] = count;
  }
  const total = Object.values(chosen).reduce((sum, count) => sum + count, 0);
  return total >= 5 && total <= 20 ? { name: name.trim(), counts: chosen } : null;
}

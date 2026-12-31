import { ROLE_DEFINITIONS, roleDefinition } from '../../shared/roles';
import type { Language } from '../api';

export type RoleCounts = Record<string, number>;

export const LAST_LINEUP_KEY = 'moonlit.lastLineup';
const MIN_PLAYERS = 5;
const MAX_PLAYERS = 20;

export interface LineupPreset {
  id: 'classic' | 'story';
  label: string;
  counts: RoleCounts;
}

function totalCount(counts: RoleCounts): number {
  return Object.values(counts).reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0);
}

function wolfCountFor(players: number): number {
  return Math.max(1, Math.floor(players / 4));
}

function makeCounts(playerCount: number, extras: string[]): RoleCounts {
  const wolves = wolfCountFor(playerCount);
  const counts: RoleCounts = { werewolf: wolves };
  let used = wolves;
  for (const key of extras) {
    if (used >= playerCount - 1) break;
    const def = roleDefinition(key);
    if (!def || (counts[key] ?? 0) >= Math.min(def.maxCount, 1)) continue;
    counts[key] = (counts[key] ?? 0) + 1;
    used += 1;
  }
  const villagers = playerCount - used;
  if (villagers > 0) counts.villager = villagers;
  return counts;
}

export function lineupsForCount(playerCount: number): LineupPreset[] {
  if (playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) return [];
  return [
    { id: 'classic', label: `Classic ${playerCount}`, counts: makeCounts(playerCount, ['seer']) },
    {
      id: 'story',
      label: `Story ${playerCount}`,
      counts: makeCounts(playerCount, ['seer', 'bodyguard', 'hunter'])
    }
  ];
}

function pluralEn(key: string, name: string, count: number): string {
  if (count === 1) return name;
  if (key === 'werewolf' || /wolf$/i.test(name)) return `${name.replace(/wolf$/i, 'wolves')}`;
  return `${name}s`;
}

export function roleName(key: string, lang: Language): string {
  const def = roleDefinition(key);
  if (!def) return key;
  return lang === 'th' ? def.th : def.en;
}

export function summarizeLineup(counts: RoleCounts, lang: Language): string[] {
  const rank = (def: (typeof ROLE_DEFINITIONS)[number]): number => {
    if (def.team === 'wolf') return 0;
    if (def.team === 'vampire') return 1;
    if (def.team === 'solo') return 2;
    return def.key === 'villager' ? 4 : 3;
  };
  return ROLE_DEFINITIONS.filter((def) => (counts[def.key] ?? 0) > 0)
    .sort((a, b) => rank(a) - rank(b))
    .map((def) => {
      const count = counts[def.key] ?? 0;
      const name = lang === 'th' ? def.th : pluralEn(def.key, def.en, count);
      return `${count} ${name}`;
    });
}

export function lineupWarnings(counts: RoleCounts, playerCount: number, lang: Language): string[] {
  if (playerCount < MIN_PLAYERS) return [];
  const total = totalCount(counts);
  const warnings: string[] = [];
  const wolves = ROLE_DEFINITIONS.filter((def) => def.team === 'wolf').reduce(
    (sum, def) => sum + (counts[def.key] ?? 0),
    0
  );
  if (total !== playerCount) {
    warnings.push(
      lang === 'th'
        ? `เลือกบทบาทแล้ว ${total} จาก ${playerCount} คน`
        : `${total} of ${playerCount} roles assigned`
    );
    return warnings;
  }
  if (wolves === 0) {
    warnings.push(
      lang === 'th'
        ? 'ยังไม่มีหมาป่าในเกม ฝ่ายชาวบ้านจะไม่สามารถหาหมาป่าได้'
        : 'No werewolves are in play, so the village has nothing to hunt.'
    );
  } else if (wolves * 2 >= playerCount) {
    warnings.push(
      lang === 'th'
        ? 'หมาป่าเกือบครึ่งหนึ่งของหมู่บ้าน เกมอาจจบเร็วเกินไป'
        : 'Wolves are nearly half the village, so the game may end too quickly.'
    );
  }
  return warnings;
}

export function saveLineup(counts: RoleCounts): void {
  try {
    window.localStorage.setItem(LAST_LINEUP_KEY, JSON.stringify(counts));
  } catch {
    /* storage unavailable */
  }
}

export function loadLineup(playerCount: number): RoleCounts | null {
  try {
    const raw = window.localStorage.getItem(LAST_LINEUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const entries = Object.entries(parsed as Record<string, unknown>);
    const counts: RoleCounts = {};
    for (const [key, value] of entries) {
      const def = roleDefinition(key);
      if (!def || typeof value !== 'number' || !Number.isInteger(value) || value < 0) return null;
      if (value > def.maxCount) return null;
      if (value > 0) counts[key] = value;
    }
    return totalCount(counts) === playerCount ? counts : null;
  } catch {
    return null;
  }
}

/** The strength of all chosen roles together: above zero helps the village. Null without any roles. */
export function lineupBalance(counts: RoleCounts): number | null {
  if (totalCount(counts) === 0) return null;
  return Object.entries(counts).reduce((sum, [key, count]) => sum + (roleDefinition(key)?.value ?? 0) * count, 0);
}

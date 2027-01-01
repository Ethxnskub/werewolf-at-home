import { fullName } from '../shared/accounts';
import type { Language } from './api';
import { pick } from './i18n';

/** The role names a player entry may carry. Missing when this viewer may not know them. */
interface WithRole {
  roleNameEn?: string | null;
  roleNameTh?: string | null;
}

/** The name of someone's role, or null when it is not known here. */
export function roleNameOf(player: WithRole, lang: Language): string | null {
  const { roleNameEn, roleNameTh } = player;
  return (lang === 'th' ? (roleNameTh ?? roleNameEn) : (roleNameEn ?? roleNameTh)) ?? null;
}

export function ownRoleName(player: WithRole, lang: Language): string {
  return roleNameOf(player, lang) ?? pick(lang, 'Unknown role', 'ไม่ทราบบทบาท');
}

/** "Ada (Seer)", or just "Ada" when her role is not known. */
export function nameWithRole(player: WithRole & { name: string }, lang: Language): string {
  const role = roleNameOf(player, lang);
  return role ? `${player.name} (${role})` : player.name;
}

/** Looks up names by id. Falls back to the id, for someone who has left. */
export function nameFinder(players: ReadonlyArray<{ id: string; name: string }>): (id: string) => string {
  return (id) => players.find((player) => player.id === id)?.name ?? id;
}

/** The same, as "Nick (username)". */
export function fullNameFinder(players: ReadonlyArray<{ id: string; name: string; username?: string | null }>): (id: string) => string {
  return (id) => {
    const player = players.find((entry) => entry.id === id);
    return player ? fullName(player) : id;
  };
}

/** Finds whom the server names, with their username. Someone who has left keeps only the name it gave. */
export function personFinder<T extends { id: string; name: string; username?: string | null }>(
  players: readonly T[]
): (id: string | null, name: string) => { name: string; username?: string | null } {
  return (id, name) => players.find((player) => player.id === id) ?? { name };
}

export function bySeat<T extends { seatNo: number }>(players: readonly T[]): T[] {
  return [...players].sort((a, b) => a.seatNo - b.seatNo);
}

/** The roles at the end of a game come without pictures, which the list of players has. */
export function withPictures<T extends { id: string }>(
  roles: readonly T[],
  players: ReadonlyArray<{ id: string; avatar?: string | null }>
): Array<T & { avatar?: string | null }> {
  return roles.map((role) => ({ ...role, avatar: players.find(({ id }) => id === role.id)?.avatar }));
}

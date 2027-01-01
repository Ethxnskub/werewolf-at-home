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

/** "Nick (username)" where only words fit, such as on the choices of a vote. */
export function fullName({ name, username }: { name: string; username?: string | null }): string {
  return username ? `${name} (${username})` : name;
}

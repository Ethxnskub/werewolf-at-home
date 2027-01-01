import { useEffect } from 'react';
import { ROLE_DEFINITIONS } from '../shared/roles';
import { roleArt } from './components/RoleCard';

const loading = new Map<string, Promise<void>>();

/** Downloads and decodes an image once, so showing it later never flashes. Never rejects. */
function preloadImage(src: string): Promise<void> {
  let task = loading.get(src);
  if (!task) {
    const image = new Image();
    image.src = src;
    task = image.decode().catch(() => undefined);
    loading.set(src, task);
  }
  return task;
}

export function preloadRole(roleKey: string | null | undefined): Promise<void> {
  const art = roleArt(roleKey);
  return art ? preloadImage(art) : Promise.resolve();
}

/** Fetches the cards of the roles in play while the browser is idle, before anyone turns one over. */
export function useRoleArt(roleKeys: string[]): void {
  const list = [...new Set(roleKeys)].sort().join(',');
  useEffect(() => {
    if (!list) return;
    const load = () => list.split(',').forEach((key) => void preloadRole(key));
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback !== 'function') {
      const timer = window.setTimeout(load, 200);
      return () => window.clearTimeout(timer);
    }
    const handle = window.requestIdleCallback(load, { timeout: 1500 });
    return () => window.cancelIdleCallback(handle);
  }, [list]);
}

/** Players receive the roles in play by name only, so that no screen of theirs holds a role's key. */
export const roleKeyByName = (name: string): string => ROLE_DEFINITIONS.find(({ en }) => en === name)?.key ?? name;

export function roleKeysByName(roles: Array<{ en: string }> | undefined): string[] {
  const names = new Set((roles ?? []).map((role) => role.en));
  return ROLE_DEFINITIONS.filter((role) => names.has(role.en)).map((role) => role.key);
}

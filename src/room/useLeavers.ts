import { useEffect, useRef } from 'react';
import type { Language, Phase } from '../api';
import { fullName } from '../../shared/accounts';
import { toast } from '../components/Toast';
import { pick } from '../i18n';

interface Table {
  phase: Phase;
  players: Array<{ id: string; name: string; username?: string | null }>;
}

/** Who is not in the running game any more. In the lobby and between games people come and go. */
export function leaversOf(before: Table | null, now: Table | null): string[] {
  if (!before || !now || before.phase === 'LOBBY' || before.phase === 'ENDED' || now.phase === 'LOBBY') return [];
  return before.players.filter(({ id }) => !now.players.some((player) => player.id === id)).map(fullName);
}

/** Tells everyone when a player has left the game, as the village is suddenly smaller. */
export function useLeavers(view: Table | null, lang: Language): void {
  const before = useRef<Table | null>(null);
  useEffect(() => {
    const gone = leaversOf(before.current, view);
    before.current = view;
    if (gone.length > 0) toast.info(pick(lang, `${gone.join(', ')} left the game`, `${gone.join(', ')} ออกจากเกมแล้ว`));
  }, [view, lang]);
}

import { useEffect, useReducer } from 'react';
import type { Language, PlayerView } from '../api';
import { DEFAULT_TIMERS } from '../../shared/timers';
import { pick } from '../i18n';
import { formatClock } from '../time';
import { PlayerName } from './PlayerName';
import { Icon } from './ui';

type Entry = Pick<PlayerView['players'][number], 'id' | 'name' | 'username' | 'awayUntil'>;

/** Whose seat is about to be given up. A locked phone has longer, and shows here only when its time runs out too. */
export function expected<T extends Entry>(players: T[], patience: number, now: number): Array<{ player: T; left: number }> {
  return players
    .flatMap((player) => (player.awayUntil ? [{ player, left: Math.max(0, player.awayUntil - now) }] : []))
    .filter(({ left }) => left <= patience)
    .sort((a, b) => a.left - b.left);
}

/** Who has lost the connection, and how long their seat still waits for them. */
export function AwayNotice({ view, youId, lang }: { view: Pick<PlayerView, 'phase' | 'settings'> & { players: Entry[] }; youId?: string; lang: Language }) {
  const [, tick] = useReducer((count: number) => count + 1, 0);
  const waiting = view.players.some(({ id, awayUntil }) => awayUntil && id !== youId);
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [waiting]);
  const patience = (view.settings.timers?.away ?? DEFAULT_TIMERS.away) * 1000;
  const away = waiting ? expected(view.players.filter(({ id }) => id !== youId), patience, Date.now()) : [];
  if (away.length === 0) return null;
  return (
    <section className="away-notice" aria-label={pick(lang, 'Lost connection', 'หลุดการเชื่อมต่อ')}>
      <Icon name="clock" size={18} />
      <div>
        <p role="status">
          <strong>{pick(lang, 'Lost connection', 'หลุดการเชื่อมต่อ')}</strong>{' '}
          <span className="small muted">
            {view.phase === 'LOBBY'
              ? pick(lang, 'Their seat waits this long.', 'ที่นั่งจะรออีกเท่านี้')
              : pick(lang, 'They are out of the game unless they come back in time.', 'หากไม่กลับมาทันเวลา จะออกจากเกม')}
          </span>
        </p>
        <ul>
          {away.map(({ player, left }) => (
            <li key={player.id}>
              <PlayerName {...player} /> <span className="tabular">{formatClock(left)}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

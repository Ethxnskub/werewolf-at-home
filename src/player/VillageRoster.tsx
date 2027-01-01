import { useMemo, type ReactNode } from 'react';
import { roleDefinition } from '../../shared/roles';
import type { DawnSummaryView, PlayerListEntryView } from '../../shared/views';
import type { Language, PlayerView } from '../api';
import { Seat } from '../components/Avatar';
import { pick } from '../i18n';
import { bySeat, roleNameOf } from '../players';
import { TalkRing } from '../voice/speaking';
import { PlayerName } from '../components/PlayerName';

/** Everyone in the village, with the roles this person may know. */
export function VillageRoster({
  players: seated,
  phase,
  dawn,
  youId,
  lang,
  children
}: {
  players: PlayerListEntryView[];
  phase: PlayerView['phase'];
  dawn?: DawnSummaryView | null;
  youId?: string;
  lang: Language;
  children?: ReactNode;
}) {
  const players = useMemo(() => {
    // At dawn the deaths are announced before the moderator confirms them.
    const fallen = new Map(phase === 'DAWN_REVIEW' ? (dawn?.deaths ?? []).map((death) => [death.id, death] as const) : []);
    return bySeat(seated.map((player) => (fallen.has(player.id) ? { ...player, ...fallen.get(player.id), alive: false } : player)));
  }, [seated, phase, dawn]);
  const alive = players.filter((player) => player.alive).length;
  return (
    <section className="pl-card" aria-label={pick(lang, 'Players in the village', 'ผู้เล่นในหมู่บ้าน')}>
      <div className="village-roster-head">
        <h3>{pick(lang, 'The village', 'หมู่บ้าน')}</h3>
        <span className="muted small tabular">
          {phase === 'LOBBY'
            ? pick(lang, `${players.length} players`, `ผู้เล่น ${players.length} คน`)
            : pick(lang, `${alive} of ${players.length} alive`, `มีชีวิต ${alive} จาก ${players.length}`)}
        </span>
      </div>
      {children}
      <ul className="seat-grid">
        {players.map((player) => {
          const role = roleNameOf(player, lang);
          const you = player.id === youId;
          return (
            <li key={player.id} className="seat-tile" data-you={you || undefined} data-dead={!player.alive || undefined}>
              <TalkRing id={player.id} />
              <Seat player={player} />
              <span className="seat-tile-copy">
                <span className="seat-tile-name"><PlayerName {...player} /></span>
                {(you || role || !player.alive) && (
                  <span className="seat-tile-note" data-team={role ? roleDefinition(player.roleKey ?? '')?.team : undefined}>
                    {you && <span className="seat-tile-you">{pick(lang, 'You', 'คุณ')}</span>}
                    {you && (role || !player.alive) && ' · '}
                    {role ?? (!player.alive && pick(lang, 'Dead', 'เสียชีวิต'))}
                    {role && !player.alive && <span className="sr-only"> · {pick(lang, 'Dead', 'เสียชีวิต')}</span>}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

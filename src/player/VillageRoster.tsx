import { useMemo } from 'react';
import type { Language, PlayerView } from '../api';
import { Seat } from '../components/Avatar';
import { pick } from '../i18n';

/** Who is still in the game, with the roles the village already knows. */
export function VillageRoster({ view, lang }: { view: PlayerView; lang: Language }) {
  const players = useMemo(() => {
    // At dawn the deaths are announced before the moderator confirms them.
    const fallen = new Map(
      view.phase === 'DAWN_REVIEW' ? (view.dawn?.deaths ?? []).map((death) => [death.id, death] as const) : []
    );
    return view.players
      .map((player) => (fallen.has(player.id) ? { ...player, ...fallen.get(player.id), alive: false } : player))
      .sort((a, b) => a.seatNo - b.seatNo);
  }, [view.players, view.phase, view.dawn]);
  const alive = players.filter((player) => player.alive).length;
  return (
    <section className="pl-card village-roster" aria-label={pick(lang, 'Players in the village', 'ผู้เล่นในหมู่บ้าน')}>
      <div className="village-roster-head">
        <h3>{pick(lang, 'The village', 'หมู่บ้าน')}</h3>
        <span className="muted small tabular">
          {pick(lang, `${alive} of ${players.length} alive`, `มีชีวิต ${alive} จาก ${players.length}`)}
        </span>
      </div>
      <ul className="seat-grid">
        {players.map((player) => {
          const role = player.alive ? null : lang === 'th' ? player.roleNameTh ?? player.roleNameEn : player.roleNameEn;
          const you = player.id === view.you.id;
          return (
            <li key={player.id} className="seat-tile" data-you={you || undefined} data-dead={!player.alive || undefined}>
              <Seat player={player} />
              <span className="seat-tile-copy">
                <span className="seat-tile-name">{player.name}</span>
                {you && player.alive && <span className="seat-tile-note seat-tile-you">{pick(lang, 'You', 'คุณ')}</span>}
                {!player.alive && (
                  <span className="seat-tile-note">
                    {you && `${pick(lang, 'You', 'คุณ')} · `}
                    {role ?? pick(lang, 'Dead', 'เสียชีวิต')}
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

import type { DawnPlayerView, Language, PlayerView } from '../api';
import { pick } from '../i18n';
import { PlayerName } from '../components/PlayerName';
import { roleNameOf } from '../players';

function Names({ title, players, lang }: { title: string; players: DawnPlayerView[]; lang: Language }) {
  return (
    <div className="nw-dawn-block">
      <h3>{title}</h3>
      {players.length > 0 ? (
        <ul className="nw-dawn-list">
          {players.map((player) => {
            const role = roleNameOf(player, lang);
            return (
              <li key={player.id} className="nw-dawn-row">
                <span className="nw-dawn-seat">{player.seatNo}</span>
                <span className="nw-dawn-name"><PlayerName {...player} /></span>
                {role && <span className="pill">{role}</span>}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="small muted">{pick(lang, 'No one died last night.', 'ไม่มีผู้เสียชีวิตเมื่อคืนนี้')}</p>
      )}
    </div>
  );
}

/** What the night left behind, for everyone to hear. */
export function DawnPanel({ view: { dawn }, lang }: { view: PlayerView; lang: Language }) {
  if (!dawn) return null;
  return (
    <section className="pl-card nw-dawn" aria-live="polite">
      <h2 className="pl-title">{pick(lang, 'What happened last night', 'เกิดอะไรขึ้นเมื่อคืนนี้')}</h2>
      <Names title={pick(lang, 'Deaths', 'ผู้เสียชีวิต')} players={dawn.deaths} lang={lang} />
      {dawn.silenced.length > 0 && (
        <Names title={pick(lang, 'Silenced today', 'ถูกปิดปากวันนี้')} players={dawn.silenced} lang={lang} />
      )}
      {dawn.sentAway.length > 0 && (
        <Names title={pick(lang, 'Sent away today', 'ถูกส่งตัวออกไปวันนี้')} players={dawn.sentAway} lang={lang} />
      )}
      {dawn.doubleElimination && (
        <p className="pl-banner warn">
          {pick(lang, 'Two players can be eliminated today.', 'วันนี้สามารถคัดออกได้สองคน')}
        </p>
      )}
    </section>
  );
}

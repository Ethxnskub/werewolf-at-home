import type { DawnPlayerView, Language, PlayerView } from '../api';
import { pick } from '../i18n';
import { Icon } from '../components/ui';

function PlayerRow({ player, lang, showRole }: { player: DawnPlayerView; lang: Language; showRole?: boolean }) {
  const role = showRole ? (lang === 'th' ? player.roleNameTh : player.roleNameEn) : null;
  return (
    <li className="nw-dawn-row">
      <span className="nw-dawn-seat">{player.seatNo}</span>
      <span className="nw-dawn-name">{player.name}</span>
      {role && <span className="pill">{role}</span>}
    </li>
  );
}

export function DawnPanel({ view, lang }: { view: PlayerView; lang: Language }) {
  const dawn = view.dawn;
  if (!dawn) return null;
  return (
    <section className="pl-card nw-dawn" aria-live="polite">
      <span className="eyebrow">
        <Icon name="sun" size={14} />
        {pick(lang, 'Dawn', 'รุ่งอรุณ')} {view.round}
      </span>
      <h2 className="pl-title">{pick(lang, 'What happened last night', 'เกิดอะไรขึ้นเมื่อคืนนี้')}</h2>
      <div className="nw-dawn-block">
        <h3>{pick(lang, 'Deaths', 'ผู้เสียชีวิต')}</h3>
        {dawn.deaths.length > 0 ? (
          <ul className="nw-dawn-list">
            {dawn.deaths.map((player) => (
              <PlayerRow key={player.id} player={player} lang={lang} showRole />
            ))}
          </ul>
        ) : (
          <p className="small muted">{pick(lang, 'No one died last night.', 'ไม่มีผู้เสียชีวิตเมื่อคืนนี้')}</p>
        )}
      </div>
      {dawn.silenced.length > 0 && (
        <div className="nw-dawn-block">
          <h3>{pick(lang, 'Silenced today', 'ถูกปิดปากวันนี้')}</h3>
          <ul className="nw-dawn-list">
            {dawn.silenced.map((player) => (
              <PlayerRow key={player.id} player={player} lang={lang} />
            ))}
          </ul>
        </div>
      )}
      {dawn.sentAway.length > 0 && (
        <div className="nw-dawn-block">
          <h3>{pick(lang, 'Sent away today', 'ถูกส่งตัวออกไปวันนี้')}</h3>
          <ul className="nw-dawn-list">
            {dawn.sentAway.map((player) => (
              <PlayerRow key={player.id} player={player} lang={lang} />
            ))}
          </ul>
        </div>
      )}
      {dawn.doubleElimination && (
        <p className="pl-banner warn">
          {pick(lang, 'Two players can be eliminated today.', 'วันนี้สามารถคัดออกได้สองคน')}
        </p>
      )}
    </section>
  );
}

import { type Language, type ModeratorView } from '../api';
import { pick, winnerLabel } from '../i18n';
import { Icon } from '../components/ui';
import { EmberBurst } from '../components/motion';
import { WinnerConfetti } from '../components/Confetti';

export function EndPanel({
  view,
  lang,
  send
}: {
  view: ModeratorView;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<void>;
}) {
  const players = [...view.players].sort((a, b) => a.seatNo - b.seatNo);
  return (
    <div className="host-grid">
      <EmberBurst winner={view.winner} />
      <WinnerConfetti winner={view.winner} />
      <section className="winner-banner">
        <p className="eyebrow">{pick(lang, 'Game over', 'จบเกม')}</p>
        <h1>{winnerLabel(view.winner, lang)}</h1>
        {view.endedReasonEn || view.endedReasonTh ? (
          <p className="muted">{lang === 'th' ? view.endedReasonTh ?? view.endedReasonEn : view.endedReasonEn ?? view.endedReasonTh}</p>
        ) : null}
        <p>
          <span className="section-label">{pick(lang, 'Winners', 'ผู้ชนะ')}</span>
          <br />
          {(view.winnerPlayerIds ?? []).length
            ? (view.winnerPlayerIds ?? []).map((id) => view.players.find((p) => p.id === id)?.name ?? id).join(', ')
            : pick(lang, 'No winners recorded for this game.', 'ไม่มีผู้ชนะในเกมนี้')}
        </p>
        {players.length > 0 && players.every((p) => !p.alive) && (
          <p className="small muted">
            {pick(lang, 'No players are left alive. Every seat is out.', 'ไม่มีผู้เล่นเหลืออยู่ ทุกที่นั่งออกจากเกมแล้ว')}
          </p>
        )}
        <div>
          <button type="button" className="btn btn-primary btn-lg" onClick={() => send('game.playAgain')}>
            {pick(lang, 'Play again', 'เล่นอีกครั้ง')}
            <Icon name="arrow-right" size={18} className="arrow" />
          </button>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head">
          <h2>{pick(lang, 'Roles', 'บทบาททั้งหมด')}</h2>
          <span className="pill">{players.length}</span>
        </div>
        <ul className="list">
          {players.map((p) => (
            <li key={p.id} className={`list-item ${p.alive ? '' : 'dead'}`}>
              <span className="seat">{p.seatNo}</span>
              <span className="grow name">{p.name}</span>
              <span className="pill">{lang === 'th' ? p.roleNameTh ?? p.roleNameEn ?? p.role ?? '?' : p.roleNameEn ?? p.roleNameTh ?? p.role ?? '?'}</span>
              <span className={`pill ${p.alive ? 'pill-ok' : 'pill-danger'}`}>{p.alive ? pick(lang, 'Alive', 'มีชีวิต') : pick(lang, 'Dead', 'เสียชีวิต')}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

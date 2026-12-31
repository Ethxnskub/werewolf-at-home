import { useMemo } from 'react';
import type { Language, PlayerView, SocketAuth } from '../api';
import { StatsButton } from '../components/StatsDialog';
import { pick } from '../i18n';

export function Lobby({ view, lang, auth }: { view: PlayerView; lang: Language; auth: SocketAuth }) {
  const players = useMemo(() => [...view.players].sort((a, b) => a.seatNo - b.seatNo), [view.players]);
  return (
    <section className="pl-card">
      <div className="panel-head">
        <h2>{pick(lang, 'Lobby', 'ห้องรอ')}</h2>
        <span className="pill pill-accent">{pick(lang, 'Waiting', 'รอเริ่ม')}</span>
      </div>
      <div className="seat-hero">
        <span className="seat">{view.you.seatNo}</span>
        <div>
          <strong>{view.you.name}</strong>
          <span className="muted small">
            {pick(lang, 'You are at seat', 'คุณนั่งที่')} {view.you.seatNo}
          </span>
        </div>
      </div>
      <ul className="list">
        {players.map((p) => (
          <li key={p.id} className="list-item">
            <span className="seat">{p.seatNo}</span>
            <span className={`dot ${p.connected ? 'dot-on' : ''}`} aria-hidden="true" />
            <span className="sr-only">{p.connected ? pick(lang, 'Online', 'ออนไลน์') : pick(lang, 'Offline', 'ออฟไลน์')}</span>
            <span className="grow name">{p.name}</span>
          </li>
        ))}
      </ul>
      <p className="muted small" style={{ marginTop: '16px' }}>
        {pick(lang, 'The game starts when the moderator deals roles.', 'เกมจะเริ่มเมื่อผู้ดำเนินเกมแจกบทบาท')}
      </p>
      <StatsButton auth={auth} lang={lang} className="btn btn-block" />
    </section>
  );
}

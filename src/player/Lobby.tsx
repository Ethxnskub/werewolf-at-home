import { useMemo } from 'react';
import type { Language, PlayerView, SocketAuth } from '../api';
import { StatsButton } from '../components/StatsDialog';
import { pick } from '../i18n';
import { Icon, type IconName } from '../components/ui';

export function Lobby({ view, lang, auth }: { view: PlayerView; lang: Language; auth: SocketAuth }) {
  const players = useMemo(() => [...view.players].sort((a, b) => a.seatNo - b.seatNo), [view.players]);
  const round: Array<{ icon: IconName; title: string; body: string }> = [
    {
      icon: 'moon',
      title: pick(lang, 'Night', 'กลางคืน'),
      body: pick(
        lang,
        'Close your eyes. If your role wakes, choose on this phone.',
        'หลับตาลง หากบทบาทของคุณตื่น ให้เลือกบนมือถือเครื่องนี้'
      )
    },
    {
      icon: 'sun',
      title: pick(lang, 'Day', 'กลางวัน'),
      body: pick(
        lang,
        'Hear who died. Talk, and nominate the player you suspect.',
        'ฟังว่าใครเสียชีวิต พูดคุย และเสนอชื่อผู้เล่นที่คุณสงสัย'
      )
    },
    {
      icon: 'vote',
      title: pick(lang, 'Vote', 'โหวต'),
      body: pick(lang, 'Decide together who has to leave.', 'ตัดสินใจร่วมกันว่าใครต้องออก')
    }
  ];
  return (
    <>
      <section className="pl-card">
        <div className="lobby-you">
          <span className="seat">{view.you.seatNo}</span>
          <div>
            <h2 className="pl-title">{pick(lang, `You're in, ${view.you.name}`, `คุณเข้าห้องแล้ว ${view.you.name}`)}</h2>
            <p className="muted small">
              {pick(
                lang,
                `Seat ${view.you.seatNo}. The game starts when the moderator deals roles.`,
                `ที่นั่ง ${view.you.seatNo} เกมจะเริ่มเมื่อผู้ดำเนินเกมแจกบทบาท`
              )}
            </p>
          </div>
        </div>
        <div className="village-roster-head">
          <h3>{pick(lang, 'Lobby', 'ห้องรอ')}</h3>
          <span className="muted small tabular" role="status">
            {pick(lang, `${players.length} seated`, `${players.length} คน`)}
          </span>
        </div>
        <ul className="seat-grid">
          {players.map((p) => (
            <li key={p.id} className="seat-tile" data-you={p.id === view.you.id || undefined}>
              <span className="seat">{p.seatNo}</span>
              <span className="seat-tile-copy">
                <span className="seat-tile-name">{p.name}</span>
                {!p.connected && <span className="seat-tile-note">{pick(lang, 'Offline', 'ออฟไลน์')}</span>}
              </span>
              {p.id === view.you.id && <span className="seat-tile-you">{pick(lang, 'You', 'คุณ')}</span>}
            </li>
          ))}
        </ul>
        <StatsButton auth={auth} lang={lang} className="btn btn-block" />
      </section>
      <section className="pl-card">
        <h3 className="lobby-round-title">{pick(lang, 'How a round goes', 'หนึ่งรอบเป็นอย่างไร')}</h3>
        <ol className="lobby-round">
          {round.map((step) => (
            <li key={step.icon}>
              <Icon name={step.icon} size={20} />
              <div>
                <strong>{step.title}</strong>
                <p className="muted small">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

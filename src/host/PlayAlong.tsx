import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { fullName } from '../../shared/accounts';
import { keepSeat, type Language, type ModeratorView } from '../api';
import { LetterCard } from '../components/LetterCard';
import { Icon } from '../components/ui';
import { pick } from '../i18n';
import { storage } from '../storage';

// For a game that runs itself. The moderator can take a seat on this same device, and
// goes back and forth between their card and the console.

/** The seat this device has in the room, if the moderator plays as well. */
function ownSeat(view: ModeratorView) {
  const seat = storage.getPlayerSession(view.roomCode);
  return view.players.find(({ id }) => id === seat?.playerId);
}

/** Takes a moderator who plays along to their card, and keeps them seated while they look after the room. */
export function usePlayAlong(view: ModeratorView | null): void {
  const navigate = useNavigate();
  const code = view?.roomCode ?? '';
  const plays = Boolean(view?.settings.auto && ownSeat(view));
  const before = useRef<string>();
  const phase = view?.phase;
  useEffect(() => {
    const last = before.current;
    before.current = phase;
    if (plays && phase === 'DEALING' && last && last !== 'DEALING') navigate(`/join/${code}`);
  }, [phase, plays, code, navigate]);
  useEffect(() => {
    const token = plays ? storage.getPlayerSession(code)?.token : undefined;
    if (!token) return;
    const ping = () => void keepSeat({ code, playerToken: token }).catch(() => undefined);
    ping();
    const timer = window.setInterval(ping, 5000);
    // Also as the phone is locked, which is the last moment to say that it is only that.
    document.addEventListener('visibilitychange', ping);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', ping);
    };
  }, [plays, code]);
}

/** In the lobby: how the moderator gets a card too. */
export function PlayAlong({ view, lang }: { view: ModeratorView; lang: Language }) {
  const navigate = useNavigate();
  const seat = ownSeat(view);
  return (
    <div className="play-along">
      <Icon name="moon" size={20} />
      <p>
        <strong>{seat ? pick(lang, `You play as ${fullName(seat)}`, `คุณเล่นในชื่อ ${fullName(seat)}`) : pick(lang, 'You can play too', 'คุณเล่นด้วยได้')}</strong>
        <span className="small muted">
          {seat
            ? pick(lang, 'Your card opens by itself when you start the game.', 'การ์ดของคุณจะเปิดเองเมื่อเริ่มเกม')
            : pick(lang, 'Take a seat on this device. You come back here with one tap.', 'นั่งเล่นในเครื่องนี้ได้เลย แล้วกลับมาหน้านี้ได้ในแตะเดียว')}
        </span>
      </p>
      <button type="button" className={`btn btn-sm ${seat ? '' : 'btn-primary'}`} onClick={() => navigate(`/join/${view.roomCode}`)}>
        {seat ? pick(lang, 'My player screen', 'หน้าผู้เล่นของฉัน') : pick(lang, 'Join as a player', 'เข้าร่วมเป็นผู้เล่น')}
      </button>
    </div>
  );
}

function nowText({ phase, progress, pendingHunterShot }: ModeratorView, lang: Language): string {
  if (pendingHunterShot) return pick(lang, 'The Hunter is choosing whom to shoot.', 'นายพรานกำลังเลือกว่าจะยิงใคร');
  switch (phase) {
    case 'DEALING':
      return pick(lang, 'The night starts once everyone has seen their card.', 'กลางคืนจะเริ่มเมื่อทุกคนดูการ์ดแล้ว');
    case 'NIGHT':
      return progress
        ? pick(
            lang,
            `Turn ${progress.stepIndex + 1} of ${progress.stepCount}. The next one starts when this one is finished.`,
            `ตาที่ ${progress.stepIndex + 1} จาก ${progress.stepCount} เมื่อเลือกเสร็จจะไปตาถัดไปเอง`
          )
        : '';
    case 'DAWN_REVIEW':
      return pick(lang, 'Everyone is reading the news. The day starts in a moment.', 'ทุกคนกำลังอ่านข่าวเมื่อคืน อีกสักครู่จะเริ่มกลางวัน');
    default:
      return pick(lang, 'The day ends with its timer, or when the village votes to end it.', 'กลางวันจบเมื่อหมดเวลา หรือเมื่อหมู่บ้านโหวตให้จบ');
  }
}

/** During the game: what it is doing, and the way back to their own card. */
export function AutoNotice({ view, lang }: { view: ModeratorView; lang: Language }) {
  const navigate = useNavigate();
  return (
    <>
      <section className="panel auto-notice" aria-label={pick(lang, 'Automatic game', 'เกมอัตโนมัติ')}>
        <div>
          <h2>{pick(lang, 'The game runs by itself', 'เกมดำเนินเอง')}</h2>
          <p role="status">{nowText(view, lang)}</p>
          <p className="small muted">
            {pick(lang, 'You may be playing, so no roles or choices are shown here.', 'คุณอาจเล่นอยู่ด้วย หน้านี้จึงไม่แสดงบทบาทหรือตัวเลือกของใคร')}
          </p>
        </div>
        {ownSeat(view) && (
          <button type="button" className="btn btn-primary" onClick={() => navigate(`/join/${view.roomCode}`)}>
            {pick(lang, 'My player screen', 'หน้าผู้เล่นของฉัน')}
            <Icon name="arrow-right" size={16} className="arrow" />
          </button>
        )}
      </section>
      <LetterCard letter={view.letter} lang={lang} className="panel" />
    </>
  );
}

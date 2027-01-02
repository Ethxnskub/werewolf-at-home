import type { ReactNode } from 'react';
import type { Language } from '../api';
import { StatusAction, StatusPanel } from '../components/StatusPanel';
import { Icon, type IconName } from '../components/ui';
import { pick } from '../i18n';

/** Fills the page once someone is no longer in the room, and shows the way out. */
export function GoneScreen({
  code,
  action,
  onLeave,
  ...panel
}: {
  lang: Language;
  setLang: (lang: Language) => void;
  code: string;
  icon: IconName;
  isBad?: boolean;
  title: string;
  /** What the button says. */
  action: string;
  onLeave: () => void;
  children: ReactNode;
}) {
  return <StatusPanel {...panel} room={code} actions={<StatusAction onClick={onLeave}>{action}</StatusAction>} />;
}

/** Says when this device or the moderator has lost the connection. */
export function ConnectionNotice({ online, hostAway, lang }: { online: boolean; hostAway: boolean; lang: Language }) {
  if (!online) {
    return (
      <div className="pl-banner warn" role="status">
        {pick(lang, 'Connection lost. Reconnecting…', 'การเชื่อมต่อขาดหาย กำลังเชื่อมต่อใหม่…')}
      </div>
    );
  }
  if (!hostAway) return null;
  return (
    <div className="pl-banner" role="status">
      {pick(
        lang,
        'The host is away. The room stays open until they return.',
        'ผู้ดำเนินเกมไม่อยู่ชั่วคราว ห้องยังเปิดอยู่จนกว่าจะกลับมา'
      )}
    </div>
  );
}

/** The shape of a screen that is on its way. */
export function ConnectingCard({ lang, cards = 1 }: { lang: Language; cards?: number }) {
  return (
    <>
      <div className="skeleton">
        <div className="sk-line sk-title" />
        <div className="sk-line" />
        <div className="sk-line sk-short" />
        {Array.from({ length: cards }, (_, i) => (
          <div key={i} className="sk-card" />
        ))}
      </div>
      <p className="muted small" style={{ marginTop: '16px' }}>
        {pick(lang, 'Connecting to the room…', 'กำลังเชื่อมต่อห้อง…')}
      </p>
    </>
  );
}

/** Why the game that was on this screen a moment ago is gone. */
export function GameStopped({ lang, seated = false }: { lang: Language; seated?: boolean }) {
  return (
    <section className="game-stopped" role="status">
      <Icon name="moon" size={22} />
      <div>
        <strong>{pick(lang, 'The moderator ended the game', 'ผู้ดำเนินเกมจบเกมนี้แล้ว')}</strong>
        <p className="small muted">
          {seated
            ? pick(lang, 'It does not count. You keep your seat for the next one.', 'เกมนี้ไม่นับคะแนน คุณยังอยู่ที่นั่งเดิมสำหรับเกมถัดไป')
            : pick(lang, 'It does not count.', 'เกมนี้ไม่นับคะแนน')}
        </p>
      </div>
    </section>
  );
}

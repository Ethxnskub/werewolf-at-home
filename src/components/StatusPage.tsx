import type { ReactNode } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { BrandMark, Icon, LangToggle, type IconName } from './ui';

interface StatusShellProps {
  lang: Language;
  setLang?: (lang: Language) => void;
  icon: IconName;
  title: string;
  body: string;
  tag?: string;
  hero?: ReactNode;
  children?: ReactNode;
}

function StatusShell({ lang, setLang, icon, title, body, tag, hero, children }: StatusShellProps) {
  return (
    <main className="kicked-screen status-screen">
      <section className="kicked-card status-card" role="alert" aria-live="assertive">
        <div className="status-head">
          <BrandMark />
          {setLang ? <LangToggle lang={lang} onChange={setLang} /> : null}
        </div>
        {hero}
        <span className="kicked-icon status-icon" aria-hidden="true">
          <Icon name={icon} size={20} />
        </span>
        {tag ? <p className="status-tag tabular">{tag}</p> : null}
        <h1>{title}</h1>
        <p className="muted">{body}</p>
        {children}
      </section>
    </main>
  );
}

export function NotFoundPage({
  code,
  lang,
  setLang,
  onHome
}: {
  code?: string;
  lang: Language;
  setLang?: (lang: Language) => void;
  onHome: () => void;
}) {
  const shownCode = code ? code.slice(0, 12) : '';
  const goHome = () => {
    setLang?.('en');
    onHome();
  };
  return (
    <StatusShell
      lang={lang}
      setLang={setLang}
      icon="moon"
      tag={shownCode ? pick(lang, `Room ${shownCode}`, `ห้อง ${shownCode}`) : undefined}
      title={
        shownCode
          ? pick(lang, 'No room with that code', 'ไม่มีห้องด้วยรหัสนี้')
          : pick(lang, 'This path leads nowhere', 'ไม่พบหน้าที่คุณเปิด')
      }
      body={
        shownCode
          ? pick(
              lang,
              `We searched the village for room ${shownCode} and found nothing. Check the six digits with your moderator, or ask them for a fresh room code.`,
              `เราไม่พบห้อง ${shownCode} ในหมู่บ้าน ตรวจสอบตัวเลขหกหลักกับผู้ดำเนินเกม หรือขอรหัสห้องใหม่`
            )
          : pick(
              lang,
              'The page you opened does not exist. It may have been mistyped or removed. Head back to the join page to enter a room code or start a game.',
              'ไม่พบหน้านี้ในหมู่บ้าน อาจพิมพ์ผิดหรือถูกลบไปแล้ว กลับไปที่หน้าเข้าร่วมเพื่อกรอกรหัสห้องหรือเริ่มเกมใหม่'
            )
      }
    >
      <div className="status-actions">
        <button type="button" className="btn btn-primary btn-lg" onClick={goHome}>
          {pick(lang, 'Join another room', 'เข้าห้องอื่น')}
        </button>
        <button type="button" className="btn btn-ghost btn-lg status-back" onClick={goHome}>
          <Icon name="arrow-left" size={14} />
          {pick(lang, 'Back to join page', 'กลับไปหน้าเข้าร่วม')}
        </button>
      </div>
    </StatusShell>
  );
}

export type ForbiddenReason = 'host' | 'direct' | 'spectator' | 'link';

const FORBIDDEN_COPY: Record<ForbiddenReason, { en: [string, string]; th: [string, string] }> = {
  host: {
    en: ['The moderator console is locked', 'Only the game moderator can open this page. Unlock it with the moderator password on this device to continue.'],
    th: ['คอนโซลผู้ดำเนินเกมถูกล็อก', 'เฉพาะผู้ดำเนินเกมเท่านั้นที่เปิดหน้านี้ได้ ปลดล็อกด้วยรหัสผ่านผู้ดำเนินเกมบนอุปกรณ์นี้เพื่อไปต่อ']
  },
  spectator: {
    en: ['This watch link is not yours', 'Watching needs the spectator link the moderator shared. Join as a player, or ask the moderator for the watch link.'],
    th: ['ลิงก์ดูเกมนี้ไม่ใช่ของคุณ', 'การดูเกมต้องใช้ลิงก์ผู้ชมที่ผู้ดำเนินเกมแชร์ไว้ เข้าร่วมในชื่อผู้เล่น หรือขอลิงก์ดูเกมจากผู้ดำเนินเกม']
  },
  link: {
    en: ['This access link is no longer valid', 'Your seat or watch pass for this room has ended. Join the room again, or ask the moderator for a new link.'],
    th: ['ลิงก์เข้าใช้งานนี้ใช้ไม่ได้แล้ว', 'สิทธิ์ผู้เล่นหรือผู้ชมของคุณสำหรับห้องนี้สิ้นสุดแล้ว เข้าห้องอีกครั้ง หรือขอลิงก์ใหม่จากผู้ดำเนินเกม']
  },
  direct: {
    en: ['This room is opened from the wrong door', 'That room exists, but rooms cannot be entered by typing the link straight into the address bar. Go to the join page and enter the room code and your name there.'],
    th: ['เปิดห้องนี้ผ่านทางที่ไม่ถูกต้อง', 'ห้องนี้มีอยู่จริง แต่ไม่สามารถเข้าห้องด้วยการพิมพ์ลิงก์ในช่องที่อยู่ได้ กรุณาไปที่หน้าเข้าร่วมแล้วกรอกรหัสห้องและชื่อของคุณที่นั่น']
  }
};

export function ForbiddenPage({
  lang,
  setLang,
  reason,
  onHome,
  action,
  hero
}: {
  lang: Language;
  setLang?: (lang: Language) => void;
  reason: ForbiddenReason;
  onHome: () => void;
  action?: ReactNode;
  hero?: ReactNode;
}) {
  const [title, body] = FORBIDDEN_COPY[reason][lang];
  return (
    <StatusShell
      lang={lang}
      setLang={setLang}
      icon="shield"
      title={title}
      body={body}
      hero={hero}
    >
      <div className="status-actions">
        {action}
        <button type="button" className="btn btn-ghost btn-lg status-back" onClick={onHome}>
          <Icon name="arrow-left" size={14} />
          {pick(lang, 'Back to join page', 'กลับไปหน้าเข้าร่วม')}
        </button>
      </div>
    </StatusShell>
  );
}

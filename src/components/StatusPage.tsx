import type { ReactNode } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { StatusAction, StatusPanel } from './StatusPanel';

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
  return (
    <StatusPanel
      lang={lang}
      setLang={setLang}
      icon="moon"
      error={404}
      room={shownCode}
      title={
        shownCode
          ? pick(lang, 'No room with that code', 'ไม่มีห้องด้วยรหัสนี้')
          : pick(lang, 'This path leads nowhere', 'ไม่พบหน้าที่คุณเปิด')
      }
      actions={<StatusAction onClick={onHome}>{pick(lang, 'Go to the join page', 'ไปหน้าเข้าร่วม')}</StatusAction>}
    >
      {shownCode
        ? pick(
            lang,
            'We searched the village and found nothing. Check the six digits with your moderator, or ask them for a new code.',
            'เราหาทั่วหมู่บ้านแล้วไม่พบห้องนี้ ตรวจสอบตัวเลขหกหลักกับผู้ดำเนินเกม หรือขอรหัสใหม่'
          )
        : pick(
            lang,
            'This page does not exist. The address may be mistyped, or the page is gone. Enter a room code on the join page instead.',
            'ไม่มีหน้านี้ ที่อยู่อาจพิมพ์ผิดหรือหน้านี้ถูกลบไปแล้ว ไปที่หน้าเข้าร่วมเพื่อกรอกรหัสห้องแทน'
          )}
    </StatusPanel>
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
  room,
  onRoom,
  onHome,
  action
}: {
  lang: Language;
  setLang?: (lang: Language) => void;
  reason: ForbiddenReason;
  room?: string;
  /** The way into the room, where one is known. */
  onRoom?: () => void;
  onHome: () => void;
  action?: ReactNode;
}) {
  const [title, body] = FORBIDDEN_COPY[reason][lang];
  return (
    <StatusPanel
      lang={lang}
      setLang={setLang}
      icon="shield"
      error={403}
      room={room}
      title={title}
      actions={
        <>
          {action}
          {onRoom && <StatusAction onClick={onRoom}>{pick(lang, `Join room ${room}`, `เข้าห้อง ${room}`)}</StatusAction>}
          <StatusAction quiet={Boolean(action || onRoom)} onClick={onHome}>
            {pick(lang, 'Go to the join page', 'ไปหน้าเข้าร่วม')}
          </StatusAction>
        </>
      }
    >
      {body}
    </StatusPanel>
  );
}

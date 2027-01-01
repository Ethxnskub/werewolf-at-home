import type { Language } from '../api';
import { pick } from '../i18n';
import { outsideLine } from '../voice/microphone';

export function kickNotice(lang: Language, confirm: boolean, name: string): string {
  return confirm
    ? pick(lang, `Confirm kick ${name}`, `ยืนยันการเตะ ${name}`)
    : pick(lang, `Kick ${name}`, `เตะ ${name}`);
}

export function lastSeenText(now: number, lastSeenAt: number | undefined, lang: Language): string {
  if (!lastSeenAt) return '';
  const mins = Math.max(0, Math.floor((now - lastSeenAt) / 60000));
  if (mins < 1) return pick(lang, 'just now', 'เมื่อสักครู่');
  if (mins < 60) return `${mins} ${pick(lang, 'min ago', 'นาทีที่แล้ว')}`;
  const hours = Math.floor(mins / 60);
  return `${hours} ${pick(lang, 'h ago', 'ชม. ที่แล้ว')}`;
}

/** Opens the join screen with the room code filled in. */
export function joinUrlFor(code: string): string {
  return `${window.location.origin}/?code=${code}`;
}

/** The same for sending around. Opened in LINE, it starts the phone's own browser, where the microphone and the camera work. */
export function shareUrlFor(code: string): string {
  return outsideLine(joinUrlFor(code));
}

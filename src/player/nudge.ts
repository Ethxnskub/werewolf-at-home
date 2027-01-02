import { useEffect, useRef } from 'react';
import type { Language, PlayerView } from '../api';
import { toast } from '../components/Toast';
import { useLatest } from '../hooks';
import { pick } from '../i18n';

/** What everyone is waiting for from this player, or null when that is somebody else. */
export function awaitedText(view: PlayerView, lang: Language): string | null {
  const { phase, round, you, nightPrompt, day, pendingHunterShot } = view;
  if (pendingHunterShot) return pendingHunterShot.canShoot ? pick(lang, 'Take your last shot.', 'ยิงนัดสุดท้ายของคุณ') : null;
  if (phase === 'NIGHT' && nightPrompt && !nightPrompt.submitted) return pick(lang, 'It is your turn. Make your choice.', 'ถึงตาคุณแล้ว เลือกได้เลย');
  if (!you.ready && (phase === 'DEALING' || (phase === 'NIGHT' && round === 1))) return pick(lang, 'Look at your role card.', 'เปิดดูการ์ดบทบาทของคุณ');
  const canVote = phase === 'VOTING' && (day?.canVoteLive || day?.canVoteDie);
  return canVote && !day?.nomination?.myVote ? pick(lang, 'You have not voted yet.', 'คุณยังไม่ได้โหวต') : null;
}

/** Shows when the moderator reminds this player. The phone also shakes, but not at night, where that would give them away. */
export function useNudge(view: PlayerView | null, lang: Language): void {
  const at = view?.nudgedAt ?? 0;
  const here = view !== null;
  const last = useRef<number | null>(null);
  const latest = useLatest({ view, lang });
  useEffect(() => {
    if (!here) return;
    const before = last.current;
    last.current = at;
    const { view: now, lang: language } = latest.current;
    // Whatever was said before this page was opened is over.
    const text = before !== null && at > before && now ? awaitedText(now, language) : null;
    if (!text) return;
    toast.add({ key: 'nudge', variant: 'warning', title: pick(language, 'Everyone is waiting for you', 'ทุกคนกำลังรอคุณ'), description: text, duration: 8000 });
    if (now?.phase !== 'NIGHT') navigator.vibrate?.([140, 80, 140]);
  }, [at, here, latest]);
}

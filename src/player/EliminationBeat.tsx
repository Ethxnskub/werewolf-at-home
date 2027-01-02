import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Language, PlayerView } from '../api';
import { prefersReducedMotion } from '../components/motion';
import { PlayerName } from '../components/PlayerName';
import { pick } from '../i18n';
import { ownRoleName } from '../players';

const BEAT_MS = 2300;
const NIGHT_PHASES = ['DEALING', 'NIGHT', 'DAWN_REVIEW'];

/** A short scene for whoever just died. */
interface Beat {
  night: boolean;
}

/** Plays once when this player dies, unless an announcement already tells them. */
export function useEliminationBeat(view: PlayerView | null): { beat: Beat | null; dismiss: () => void } {
  const [beat, setBeat] = useState<Beat | null>(null);
  const wasAlive = useRef(false);
  useEffect(() => {
    if (!view) return;
    const justDied = wasAlive.current && !view.you.alive;
    wasAlive.current = view.you.alive;
    const announced = [view.voteOut, ...view.dayDeaths].some((death) => death?.player.id === view.you.id);
    if (!justDied || announced || view.phase === 'ENDED' || prefersReducedMotion()) return;
    setBeat({ night: NIGHT_PHASES.includes(view.phase) });
  }, [view]);
  const dismiss = useCallback(() => setBeat(null), []);
  useEffect(() => {
    if (!beat) return;
    const timer = window.setTimeout(dismiss, BEAT_MS);
    return () => window.clearTimeout(timer);
  }, [beat, dismiss]);
  return { beat, dismiss };
}

export function EliminationBeat({
  you,
  lang,
  night,
  onDismiss
}: Beat & { you: PlayerView['you']; lang: Language; onDismiss: () => void }) {
  const title = night
    ? pick(lang, 'Taken in the night', 'คืนนั้นพรากคุณไป')
    : pick(lang, 'Voted out by the village', 'หมู่บ้านลงมติให้คุณออก');
  const line = night
    ? pick(lang, 'The village wakes to find you gone.', 'หมู่บ้านตื่นขึ้นมาและพบว่าคุณจากไป')
    : pick(lang, 'Your seat is closed for this game.', 'ที่นั่งของคุณปิดสำหรับเกมนี้');
  return (
    <div
      className={`beat-overlay ${night ? 'beat-night' : 'beat-day'}`}
      role="status"
      aria-live="assertive"
      onClick={onDismiss}
    >
      <span className="beat-vignette" aria-hidden="true" />
      <span className="beat-embers" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <i key={i} style={{ '--i': i } as CSSProperties} />
        ))}
      </span>
      <div className="beat-card">
        <span className="beat-seat" aria-hidden="true">
          <span>{you.seatNo}</span>
          <span className="beat-slash" />
        </span>
        <p className="eyebrow">
          <span>
            {pick(lang, 'Seat', 'ที่นั่ง')} {you.seatNo} · <PlayerName {...you} />
          </span>
        </p>
        <h2 className="beat-title">{title}</h2>
        <p className="beat-role">
          {pick(lang, 'You were', 'คุณคือ')} <strong>{ownRoleName(you, lang)}</strong>
        </p>
        <p className="muted small">{line}</p>
        <p className="beat-hint">{pick(lang, 'Tap to continue', 'แตะเพื่อดำเนินต่อ')}</p>
      </div>
    </div>
  );
}

import { useState } from 'react';
import type { Language, PlayerListEntryView, PlayerTargetView } from '../api';
import { Seat } from '../components/Avatar';
import { pick } from '../i18n';
import type { Send } from '../room/useSend';
import { useSkillCast } from './night/SkillCast';

/** The Hunter's last shot. */
export function HunterPanel({
  players,
  targets,
  lang,
  send
}: {
  players: PlayerListEntryView[];
  targets: PlayerTargetView[];
  lang: Language;
  send: Send;
}) {
  const { layer, castSkill } = useSkillCast();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const shoot = async (targetId: string | null) => {
    if (sending) return;
    setSending(true);
    setFailed(false);
    const ok = await send('hunter.shoot', { targetId });
    if (ok) castSkill('hunter');
    setFailed(!ok);
    setSending(false);
  };
  return (
    <>
      <section className="pl-card" aria-busy={sending}>
        <div className="pl-title">{pick(lang, 'Hunter shot', 'การยิงของนายพราน')}</div>
        <p className="small muted">{pick(lang, 'Choose one player to shoot, or skip.', 'เลือกผู้เล่นหนึ่งคนที่จะยิง หรือข้าม')}</p>
        {failed && (
          <p className="pl-banner warn nw-inline-error" role="alert">
            {pick(lang, 'The shot did not go through. Try again.', 'ยิงไม่สำเร็จ ลองอีกครั้ง')}
          </p>
        )}
        <div className="pl-targets">
          {targets.map((t) => (
            <button
              key={t.id}
              type="button"
              className="pl-target"
              disabled={sending}
              onClick={() => void shoot(t.id)}
            >
              <Seat player={players.find((player) => player.id === t.id)} />
              {t.name}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-block" disabled={sending} onClick={() => void shoot(null)}>
          {sending ? pick(lang, 'Shooting…', 'กำลังยิง…') : pick(lang, 'Skip the shot', 'ข้ามการยิง')}
        </button>
      </section>
      {layer}
    </>
  );
}

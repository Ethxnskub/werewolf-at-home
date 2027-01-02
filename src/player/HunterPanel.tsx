import { useState } from 'react';
import type { Language, PlayerListEntryView, PlayerTargetView } from '../api';
import { Seat } from '../components/Avatar';
import { HunterSight } from '../components/HunterAim';
import { PlayerName } from '../components/PlayerName';
import { SecondsLeft } from '../components/clock';
import { useSecondTap } from '../hooks';
import { pick } from '../i18n';
import { personFinder } from '../players';
import type { Send } from '../room/useSend';
import { useSkillCast } from './night/SkillCast';

const NOBODY = 'nobody';

/** The Hunter's last shot. */
export function HunterPanel({
  players,
  targets,
  deadline,
  lang,
  send
}: {
  players: PlayerListEntryView[];
  targets: PlayerTargetView[];
  /** When the game goes on without the shot. */
  deadline?: number | null;
  lang: Language;
  send: Send;
}) {
  const { layer, castSkill } = useSkillCast();
  const aim = useSecondTap<string>(6000);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The first tap aims, the second one shoots. There is no way back from it. */
  const shoot = async (targetId: string | null) => {
    if (sending || !aim.press(targetId ?? NOBODY)) return;
    setSending(true);
    setFailed(false);
    const ok = await send('hunter.shoot', { targetId });
    if (ok) castSkill('hunter');
    setFailed(!ok);
    setSending(false);
  };
  return (
    <>
      <section className="pl-card hunter-own" aria-busy={sending}>
        <div className="hunter-aim">
          <HunterSight />
          <div className="hunter-aim-copy">
            <h2 className="pl-title">{pick(lang, 'Your last shot', 'กระสุนนัดสุดท้ายของคุณ')}</h2>
            <p className="muted small">
              {pick(lang, 'You may take one player along. Everyone is waiting for you.', 'คุณยิงผู้เล่นได้หนึ่งคนก่อนจากไป ทุกคนกำลังรอคุณ')}
              {deadline && <SecondsLeft deadline={deadline} lang={lang} />}
            </p>
          </div>
        </div>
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
              data-aimed={aim.armed === t.id || undefined}
              disabled={sending}
              onClick={() => void shoot(t.id)}
            >
              <Seat player={players.find((player) => player.id === t.id)} />
              <span className="grow"><PlayerName {...personFinder(players)(t.id, t.name)} /></span>
              {aim.armed === t.id && <strong className="pl-target-confirm">{pick(lang, 'Tap again to shoot', 'แตะอีกครั้งเพื่อยิง')}</strong>}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-block" disabled={sending} onClick={() => void shoot(null)}>
          {sending
            ? pick(lang, 'Shooting…', 'กำลังยิง…')
            : aim.armed === NOBODY
              ? pick(lang, 'Tap again to shoot nobody', 'แตะอีกครั้งเพื่อไม่ยิงใคร')
              : pick(lang, 'Shoot nobody', 'ไม่ยิงใคร')}
        </button>
      </section>
      {layer}
    </>
  );
}

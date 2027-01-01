import { useEffect } from 'react';
import { fullName } from '../../../shared/accounts';
import type { Language, ModeratorPlayerView, ModeratorView } from '../../api';
import { HunterSight } from '../../components/HunterAim';
import { PlayerName } from '../../components/PlayerName';
import { useSecondTap } from '../../hooks';
import { pick } from '../../i18n';
import type { Send } from '../../room/useSend';
import { Panel } from '../Panel';

// Small panels that appear when a role needs the moderator.

const NOBODY = 'nobody';

/** A Hunter who is out is choosing. The moderator can do it for someone without a phone. */
export function HunterShot({
  shot,
  players,
  lang,
  send
}: {
  shot: NonNullable<ModeratorView['pendingHunterShot']>;
  players: ModeratorPlayerView[];
  lang: Language;
  send: Send;
}) {
  const name = shot.hunterName;
  const aim = useSecondTap<string>();
  // The first tap asks, because a shot ends someone's game.
  const shoot = (targetId: string) => {
    if (aim.press(targetId)) void send('hunter.shoot', { targetId: targetId === NOBODY ? null : targetId });
  };
  const away = players.some((player) => player.id === shot.hunterId && !player.connected);
  return (
    <Panel
      className="hunter-turn"
      role="status"
      title={pick(lang, 'The Hunter is choosing whom to shoot', 'นายพรานกำลังเลือกว่าจะยิงใคร')}
      badge={away && <span className="pill">{pick(lang, 'Action needed', 'ต้องดำเนินการ')}</span>}
    >
      <div className="hunter-aim">
        <HunterSight />
        <div className="hunter-aim-copy">
          <p>
            {away
              ? pick(lang, `${name} is offline. Ask them and choose below.`, `${name} ออฟไลน์อยู่ ถามแล้วเลือกให้ด้านล่าง`)
              : pick(lang, `${name} is choosing on their phone. The game waits.`, `${name} กำลังเลือกบนมือถือ เกมหยุดรออยู่`)}
          </p>
          {!away && (
            <p className="small muted">{pick(lang, 'If they cannot, choose for them:', 'หากเลือกเองไม่ได้ เลือกแทนได้ที่นี่:')}</p>
          )}
        </div>
      </div>
      <div className="hunter-targets">
        {players
          .filter((p) => p.alive && p.id !== shot.hunterId)
          .map((p) => (
            <button key={p.id} type="button" className={`btn btn-sm ${aim.armed === p.id ? 'btn-danger' : ''}`} onClick={() => shoot(p.id)}>
              {aim.armed === p.id ? pick(lang, `Shoot ${fullName(p)}?`, `ยิง ${fullName(p)}?`) : <PlayerName {...p} />}
            </button>
          ))}
        <button type="button" className={`btn btn-sm ${aim.armed === NOBODY ? 'btn-danger' : 'btn-ghost'}`} onClick={() => shoot(NOBODY)}>
          {aim.armed === NOBODY ? pick(lang, 'Really no shot?', 'ไม่ยิงแน่ใช่ไหม?') : pick(lang, 'No shot', 'ไม่ยิง')}
        </button>
      </div>
    </Panel>
  );
}

/** A reminder of whom the Vampires marked for today. */
export function VampireMark({ targetName, lang }: { targetName: string; lang: Language }) {
  return (
    <Panel
      title={pick(lang, 'Pending vampire kill', 'การสังหารของแวมไพร์')}
      badge={<span className="pill">{pick(lang, 'Pending', 'รอดำเนินการ')}</span>}
    >
      <p>{targetName}</p>
    </Panel>
  );
}

/** The moderator hears whether the word was said. */
export function TeenageWerewolf({
  player,
  phase,
  lang,
  send
}: {
  player: ModeratorPlayerView;
  phase: ModeratorView['phase'];
  lang: Language;
  send: Send;
}) {
  const { armed, press, disarm } = useSecondTap<'said' | 'not_said'>();
  useEffect(disarm, [phase, disarm]);
  const judge = (verdict: 'said' | 'not_said') => {
    if (press(verdict)) void send('moderator.override', { action: 'teenage', playerId: player.id, said: verdict === 'said' });
  };
  return (
    <Panel title={pick(lang, `Teenage Werewolf: ${fullName(player)}`, `วัยรุ่นมนุษย์หมาป่า: ${fullName(player)}`)}>
      <p className="small muted">
        {pick(lang, 'Has to say "werewolf" out loud every day.', 'ต้องพูดคำว่า "มนุษย์หมาป่า" ทุกวัน')}
      </p>
      <div className="row">
        <button type="button" className={`btn btn-sm ${armed === 'said' ? 'kick-confirm' : ''}`} onClick={() => judge('said')}>
          {armed === 'said'
            ? pick(lang, 'Confirm: said it?', 'ยืนยัน: พูดแล้ว?')
            : pick(lang, 'Said "werewolf"', 'พูดว่า "มนุษย์หมาป่า"')}
        </button>
        <button
          type="button"
          className={`btn btn-sm btn-danger ${armed === 'not_said' ? 'kick-confirm' : ''}`}
          onClick={() => judge('not_said')}
        >
          {armed === 'not_said'
            ? pick(lang, 'Confirm: dies?', 'ยืนยัน: เสียชีวิต?')
            : pick(lang, 'Did not say it: dies', 'ไม่ได้พูด: เสียชีวิต')}
        </button>
      </div>
    </Panel>
  );
}

import { useEffect } from 'react';
import type { Language, ModeratorPlayerView, ModeratorView } from '../../api';
import { useSecondTap } from '../../hooks';
import { pick } from '../../i18n';
import type { Send } from '../../room/useSend';
import { Panel } from '../Panel';

// Small panels that appear when a role needs the moderator.

/** For a Hunter who cannot use their phone. */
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
  return (
    <Panel
      title={pick(lang, 'Hunter shot', 'การยิงของนายพราน')}
      badge={<span className="pill pill-danger">{pick(lang, 'Action needed', 'ต้องดำเนินการ')}</span>}
    >
      <p style={{ marginBottom: '12px' }}>
        {shot.hunterName} {pick(lang, 'may shoot one player.', 'สามารถยิงผู้เล่นหนึ่งคน')}
      </p>
      <div className="row">
        {players
          .filter((p) => p.alive && p.id !== shot.hunterId)
          .map((p) => (
            <button key={p.id} type="button" className="btn btn-sm btn-danger" onClick={() => send('hunter.shoot', { targetId: p.id })}>
              {p.name}
            </button>
          ))}
        <button type="button" className="btn btn-sm" onClick={() => send('hunter.shoot', { targetId: null })}>
          {pick(lang, 'Skip', 'ข้าม')}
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
      badge={<span className="pill pill-danger">{pick(lang, 'Pending', 'รอดำเนินการ')}</span>}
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
    <Panel title={pick(lang, `Teenage Werewolf: ${player.name}`, `วัยรุ่นมนุษย์หมาป่า: ${player.name}`)}>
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

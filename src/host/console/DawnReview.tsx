import { useState } from 'react';
import type { DawnPlayerView, Language, ModeratorNightView, ModeratorPlayerView, ModeratorView } from '../../api';
import { PlayerName } from '../../components/PlayerName';
import { Icon } from '../../components/ui';
import { pick } from '../../i18n';
import { roleNameOf } from '../../players';
import type { Send } from '../../room/useSend';
import { Panel } from '../Panel';

function People({ people, lang }: { people: DawnPlayerView[]; lang: Language }) {
  return (
    <ul className="dawn-people">
      {people.map((player) => {
        const role = roleNameOf(player, lang);
        return (
          <li key={player.id}>
            <PlayerName {...player} />
            {role && ` · ${role}`}
          </li>
        );
      })}
    </ul>
  );
}

/** Who died tonight. The moderator can correct it before the village hears it. */
export function DawnReview({
  night,
  saved,
  dawn,
  players,
  lang,
  send
}: {
  night: ModeratorNightView;
  /** The deaths as the server has them. */
  saved: string[];
  dawn: ModeratorView['dawn'];
  players: ModeratorPlayerView[];
  lang: Language;
  send: Send;
}) {
  const [deathIds, setDeathIds] = useState(saved);
  const deathsChanged = deathIds.length !== saved.length || deathIds.some((id) => !saved.includes(id));
  const toggle = (id: string) =>
    setDeathIds((before) => (before.includes(id) ? before.filter((other) => other !== id) : [...before, id]));
  return (
    <Panel
      title={pick(lang, 'Night review', 'ตรวจสอบกลางคืน')}
      badge={<span className="pill">{pick(lang, 'Ready', 'พร้อม')}</span>}
    >
      <div className="dawn-ready" role="status" aria-live="polite">
        <span className="dawn-icon" aria-hidden="true">
          <Icon name="sun" size={18} />
        </span>
        <div className="grow">
          <strong>{pick(lang, 'Night complete. Dawn review', 'จบกลางคืนแล้ว ตรวจสอบรุ่งอรุณ')}</strong>
          <p className="small muted">
            {night.confirmed
              ? pick(lang, 'Dawn confirmed. Day phase is open.', 'ยืนยันรุ่งอรุณแล้ว เข้าสู่ช่วงกลางวัน')
              : pick(lang, 'Check the deaths, adjust if needed, then confirm to open the day.', 'ตรวจรายชื่อผู้เสียชีวิต ปรับแก้หากจำเป็น แล้วกดยืนยันเพื่อเริ่มกลางวัน')}
          </p>
        </div>
      </div>
      <div className="stack">
        {dawn && (
          <dl className="kv">
            <dt>{pick(lang, 'Deaths', 'ผู้เสียชีวิต')}</dt>
            <dd>
              {dawn.deaths.length
                ? <People people={dawn.deaths} lang={lang} />
                : pick(lang, 'None', 'ไม่มี')}
            </dd>
            {dawn.silenced.length > 0 && (
              <>
                <dt>{pick(lang, 'Silenced today', 'ถูกปิดปากวันนี้')}</dt>
                <dd><People people={dawn.silenced} lang={lang} /></dd>
              </>
            )}
            {dawn.sentAway.length > 0 && (
              <>
                <dt>{pick(lang, 'Sent away today', 'ถูกส่งตัวออกไปวันนี้')}</dt>
                <dd><People people={dawn.sentAway} lang={lang} /></dd>
              </>
            )}
            {dawn.doubleElimination && (
              <>
                <dt>{pick(lang, 'Today', 'วันนี้')}</dt>
                <dd>{pick(lang, 'Two players can be eliminated today.', 'วันนี้สามารถคัดออกได้สองคน')}</dd>
              </>
            )}
          </dl>
        )}
        {!night.confirmed && (
          <>
            <div>
              <p className="small muted" style={{ marginBottom: '4px' }}>
                {pick(lang, 'Adjust deaths (tap players):', 'ปรับรายชื่อผู้เสียชีวิต (แตะผู้เล่น):')}
              </p>
              <div className="row">
                {players
                  .filter((p) => p.alive)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`btn btn-sm ${deathIds.includes(p.id) ? 'btn-danger' : ''}`}
                      aria-pressed={deathIds.includes(p.id)}
                      onClick={() => toggle(p.id)}
                    >
                      <PlayerName {...p} />
                    </button>
                  ))}
              </div>
            </div>
            {deathsChanged && (
              <p className="small" role="status">
                {pick(lang, 'Save your changes to the deaths before you open the day.', 'บันทึกรายชื่อที่แก้ไขก่อนเริ่มกลางวัน')}
              </p>
            )}
            <div className="row">
              {deathsChanged && (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => send('night.setDeaths', { deathIds })}
                >
                  {pick(lang, 'Save deaths', 'บันทึกผู้เสียชีวิต')}
                </button>
              )}
              <button
                type="button"
                className={deathsChanged ? 'btn btn-lg' : 'btn btn-primary btn-lg'}
                disabled={deathsChanged}
                onClick={() => send('night.confirm')}
              >
                {pick(lang, 'Confirm and open day', 'ยืนยันและเริ่มกลางวัน')}
              </button>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}

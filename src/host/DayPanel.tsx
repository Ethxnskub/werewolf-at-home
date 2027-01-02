import type { Language, ModeratorDayView, ModeratorView } from '../api';
import { useSecondTap } from '../hooks';
import { lastVoteText, nominationStatusLabel, pick } from '../i18n';
import { fullNameFinder, personFinder } from '../players';
import type { Send } from '../room/useSend';
import { Icon, MoonMark } from '../components/ui';
import { DayFlip } from '../components/clock';
import { Kbd, useShortcut } from '../components/Kbd';
import { PlayerName } from '../components/PlayerName';
import { VoteBars } from '../components/VoteBars';
import { NudgeButton } from './NudgeButton';

export function DayPanel({
  view,
  day,
  lang,
  send
}: {
  view: ModeratorView;
  day: ModeratorDayView;
  lang: Language;
  send: Send;
}) {
  const nom = day.nomination;
  const auto = Boolean(view.settings.auto);
  const person = personFinder(view.players);
  const voters = nom?.eligibleVoters ?? [];
  const waiting = voters.filter((voter) => !voter.hasVoted).length;
  const open = nom?.status === 'nominated' || nom?.status === 'voting';
  // Nothing moves until the Hunter has fired.
  const frozen = Boolean(view.pendingHunterShot);
  const end = useSecondTap();
  const togglePause = () => {
    if (!frozen) void send('day.pause', { paused: !day.paused });
  };
  useShortcut('P', togglePause);
  const askingToEnd = Boolean(end.armed && nom);
  const endDay = () => {
    // Ending the day closes an open nomination, so that one case asks first.
    if (nom && !end.press(true)) return;
    void send('day.end');
  };

  return (
    <section className="panel">
      <div className="day-top">
        <div>
          <h2>
            {pick(lang, 'Day', 'กลางวัน')} {view.round}
          </h2>
          {day.paused && (
            <span className="pill" style={{ marginTop: '8px' }}>
              {pick(lang, 'Timer paused', 'หยุดเวลาไว้')}
            </span>
          )}
        </div>
        <DayFlip day={day} phase={view.phase} label={pick(lang, 'Time remaining', 'เวลาที่เหลือ')} />
      </div>
      <div className="day-controls">
        <button type="button" className="btn btn-sm" aria-keyshortcuts="P" disabled={frozen} onClick={togglePause}>
          {day.paused && !frozen ? pick(lang, 'Resume', 'เล่นต่อ') : pick(lang, 'Pause', 'หยุดชั่วคราว')}
          <Kbd>P</Kbd>
        </button>
        <button type="button" className="btn btn-sm" onClick={() => send('day.extend', { ms: 60000 })}>
          +1 {pick(lang, 'min', 'นาที')}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => send('day.extend', { ms: 300000 })}>
          +5 {pick(lang, 'min', 'นาที')}
        </button>
        {!auto && (
          <button type="button" className={`btn btn-sm day-end ${askingToEnd ? 'btn-danger' : ''}`} disabled={frozen} onClick={endDay}>
            {askingToEnd ? pick(lang, 'Confirm?', 'ยืนยัน?') : pick(lang, 'End day', 'จบกลางวัน')}
          </button>
        )}
      </div>
      {askingToEnd && (
        <p className="small day-end-note" role="alert">
          {pick(lang, 'A nomination is open. Ending the day closes it.', 'มีการเสนอชื่ออยู่ ถ้าจบกลางวัน การเสนอชื่อจะถูกยกเลิก')}
        </p>
      )}
      {day.endVote.votes > 0 && (
        <p className="small end-day-tally" role="status">
          {pick(lang, 'Votes to end the day', 'โหวตจบกลางวัน')}: {day.endVote.votes}/{day.endVote.needed}
          {day.endVote.names.length > 0 && ` · ${day.endVote.names.join(', ')}`}
        </p>
      )}
      {!nom ? (
        <div className="empty">
          <MoonMark size={20} />
          <p>{pick(lang, 'No nomination yet.', 'ยังไม่มีการเสนอชื่อ')}</p>
        </div>
      ) : (
        <div className="nom-card">
          <div className="nom-head">
            <div>
              <p className="section-label">{pick(lang, 'Nomination', 'การเสนอชื่อ')}</p>
              <p className="nom-name"><PlayerName {...person(nom.nomineeId, nom.nomineeName)} /></p>
              <p className="muted small">
                {pick(lang, 'nominated by', 'ถูกเสนอโดย')} <PlayerName {...person(nom.nominatorId, nom.nominatorName)} />
                {nom.seconderName && <> · {pick(lang, 'seconded by', 'รับรองโดย')} <PlayerName {...person(nom.seconderId, nom.seconderName)} /></>}
              </p>
            </div>
            <span className="pill">{nominationStatusLabel(nom.status, lang)}</span>
          </div>
          {auto ? (
            <p role="status">{pick(lang, `${voters.length - waiting} of ${voters.length} have voted`, `โหวตแล้ว ${voters.length - waiting} จาก ${voters.length}`)}</p>
          ) : (
            <VoteBars {...nom.tally} lang={lang} voted={open ? { count: voters.length - waiting, of: voters.length } : undefined} />
          )}
          {nom.status === 'voting' && (
            <ul className="voter-grid" aria-label={pick(lang, 'Who has voted', 'ใครโหวตแล้ว')}>
              {voters.map((v) => (
                <li key={v.id} className="voter" data-voted={v.hasVoted || undefined}>
                  <Icon name={v.hasVoted ? 'check' : 'clock'} size={14} />
                  <span className="voter-name"><PlayerName {...person(v.id, v.name)} /></span>
                  {v.voteWeight > 1 && (
                    <span className="voter-weight">
                      ×{v.voteWeight}
                      <span className="sr-only"> {pick(lang, 'votes', 'เสียง')}</span>
                    </span>
                  )}
                  <span className="sr-only">
                    {v.hasVoted ? pick(lang, 'Voted', 'โหวตแล้ว') : pick(lang, 'Waiting', 'รอ')}
                  </span>
                  {!v.hasVoted && <NudgeButton player={v} lang={lang} send={send} />}
                </li>
              ))}
            </ul>
          )}
          {view.phase === 'VOTING' && nom.status === 'voting' && !auto && (
            <div className="vote-resolve">
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                onClick={() => send('vote.resolve', { martyrSacrifice: false })}
              >
                {pick(lang, 'Resolve vote', 'สรุปผลโหวต')}
              </button>
              {waiting > 0 && (
                <p className="small muted">
                  {pick(
                    lang,
                    `${waiting} still to vote. A missing vote counts as live.`,
                    `ยังไม่โหวต ${waiting} คน คนที่ไม่โหวตจะนับเป็นให้อยู่`
                  )}
                </p>
              )}
            </div>
          )}
        </div>
      )}
      {day.lastVoteResult && (
        <p className="small muted" style={{ marginTop: '12px' }}>
          {lastVoteText(day.lastVoteResult, fullNameFinder(view.players), lang)}
        </p>
      )}
    </section>
  );
}

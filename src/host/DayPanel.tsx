import { useState } from 'react';
import { timerRemaining, type DayView, type Language, type ModeratorView } from '../api';
import { nominationStatusLabel, pick } from '../i18n';
import { Icon, MoonMark } from '../components/ui';
import { FlipCountdown } from '../components/FlipCountdown';
import { Kbd, useShortcut } from '../components/Kbd';
import { VoteBars } from '../components/VoteBars';

export function DayPanel({
  view,
  day,
  lang,
  send,
  now
}: {
  view: ModeratorView;
  day: DayView;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<void>;
  now: number;
}) {
  const remaining = timerRemaining(day, view.phase, now);
  const nameOf = (id: string | undefined | null) => view.players.find((p) => p.id === id)?.name ?? id ?? '?';
  const nom = day.nomination;
  const votes = nom?.votes ?? {};
  const live = Object.values(votes).filter((v) => v === 'live').length;
  const die = Object.values(votes).filter((v) => v === 'die').length;
  const eligible = Math.max(1, (nom?.eligibleVoters ?? []).length);
  const waiting = (nom?.eligibleVoters ?? []).filter((v) => !v.hasVoted).length;
  const [confirmEnd, setConfirmEnd] = useState(false);
  const togglePause = () => void send('day.pause', { paused: !day.paused });
  useShortcut('P', togglePause);
  const askingToEnd = confirmEnd && Boolean(nom);
  const endDay = () => {
    // Ending the day closes an open nomination, so that one case asks first.
    if (nom && !askingToEnd) {
      setConfirmEnd(true);
      window.setTimeout(() => setConfirmEnd(false), 3500);
      return;
    }
    setConfirmEnd(false);
    void send('day.end');
  };

  return (
    <section className="panel panel-day">
      <div className="day-top">
        <div>
          <p className="section-label">{pick(lang, 'Day phase', 'ช่วงกลางวัน')}</p>
          <h2>
            {pick(lang, 'Day', 'กลางวัน')} {view.round}
          </h2>
          {day.paused && (
            <span className="pill pill-warn" style={{ marginTop: '8px' }}>
              {pick(lang, 'Timer paused', 'หยุดเวลาไว้')}
            </span>
          )}
        </div>
        <FlipCountdown
          remainingMs={remaining ?? 0}
          paused={day.paused}
          label={pick(lang, 'Time remaining', 'เวลาที่เหลือ')}
        />
      </div>
      <div className="day-controls">
        <button type="button" className="btn btn-sm" aria-keyshortcuts="P" onClick={togglePause}>
          {day.paused ? pick(lang, 'Resume', 'เล่นต่อ') : pick(lang, 'Pause', 'หยุดชั่วคราว')}
          <Kbd>P</Kbd>
        </button>
        <button type="button" className="btn btn-sm" onClick={() => send('day.extend', { ms: 60000 })}>
          +1 {pick(lang, 'min', 'นาที')}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => send('day.extend', { ms: 300000 })}>
          +5 {pick(lang, 'min', 'นาที')}
        </button>
        <button type="button" className={`btn btn-sm day-end ${askingToEnd ? 'btn-danger' : ''}`} onClick={endDay}>
          {askingToEnd ? pick(lang, 'End day during a nomination?', 'จบกลางวันทั้งที่มีการเสนอชื่อ?') : pick(lang, 'End day', 'จบกลางวัน')}
        </button>
      </div>
      {day.endVote.votes > 0 && (
        <p className="small end-day-tally" role="status">
          {pick(lang, 'Votes to end the day', 'โหวตจบกลางวัน')}: {day.endVote.votes}/{day.endVote.needed} ({day.endVote.names.join(', ')})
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
              <p className="nom-name">{nom.nomineeName ?? nameOf(nom.nomineeId)}</p>
              <p className="muted small">
                {pick(lang, 'nominated by', 'ถูกเสนอโดย')} {nom.nominatorName ?? nameOf(nom.nominatorId)}
                {nom.seconderName ? ` · ${pick(lang, 'seconded by', 'รับรองโดย')} ${nom.seconderName}` : ''}
              </p>
            </div>
            <span className="pill pill-accent">{nominationStatusLabel(nom.status, lang)}</span>
          </div>
          <VoteBars live={live} die={die} eligible={eligible} lang={lang} voted={live + die} />
          {nom.status === 'voting' && nom.eligibleVoters && (
            <ul className="voter-grid" aria-label={pick(lang, 'Who has voted', 'ใครโหวตแล้ว')}>
              {nom.eligibleVoters.map((v) => (
                <li key={v.id} className="voter" data-voted={v.hasVoted || undefined}>
                  <Icon name={v.hasVoted ? 'check' : 'clock'} size={14} />
                  <span className="voter-name">{v.name}</span>
                  {v.voteWeight > 1 && (
                    <span className="voter-weight">
                      ×{v.voteWeight}
                      <span className="sr-only"> {pick(lang, 'votes', 'เสียง')}</span>
                    </span>
                  )}
                  <span className="sr-only">
                    {v.hasVoted ? pick(lang, 'Voted', 'โหวตแล้ว') : pick(lang, 'Waiting', 'รอ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {view.phase === 'VOTING' && nom.status === 'voting' && (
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
          {pick(lang, 'Last vote', 'ผลโหวตล่าสุด')}: {day.lastVoteResult.eliminated
            ? `${nameOf(day.lastVoteResult.nomineeId)} ${pick(lang, 'was voted out', 'ถูกโหวตให้ออก')}`
            : day.lastVoteResult.princeSurvived
              ? pick(lang, 'The Prince survived', 'เจ้าชายรอดชีวิต')
              : pick(lang, 'No one was removed', 'ไม่มีใครถูกขับออก')}
        </p>
      )}
    </section>
  );
}

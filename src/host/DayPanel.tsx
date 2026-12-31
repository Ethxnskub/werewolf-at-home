import { timerRemaining, type DayView, type Language, type ModeratorView } from '../api';
import { nominationStatusLabel, pick } from '../i18n';
import { MoonMark } from '../components/ui';
import { FlipCountdown } from '../components/FlipCountdown';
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
        <button type="button" className="btn btn-sm" onClick={() => send('day.pause', { paused: !day.paused })}>
          {day.paused ? pick(lang, 'Resume', 'เล่นต่อ') : pick(lang, 'Pause', 'หยุดชั่วคราว')}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => send('day.extend', { ms: 60000 })}>
          +1 {pick(lang, 'min', 'นาที')}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => send('day.extend', { ms: 300000 })}>
          +5 {pick(lang, 'min', 'นาที')}
        </button>
        <button type="button" className="btn btn-sm btn-danger" onClick={() => send('day.end')}>
          {pick(lang, 'End day', 'จบกลางวัน')}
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
          {nom.eligibleVoters && (
            <ul className="list">
              {nom.eligibleVoters.map((v) => (
                <li key={v.id} className="list-item">
                  <span className="grow name">{v.name}</span>
                  <span className="pill">
                    {pick(lang, 'weight', 'น้ำหนัก')} {v.voteWeight}
                  </span>
                  <span className={`pill ${v.hasVoted ? 'pill-ok' : ''}`}>
                    {v.hasVoted ? pick(lang, 'Voted', 'โหวตแล้ว') : pick(lang, 'Waiting', 'รอ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {view.phase === 'VOTING' && nom.status === 'voting' && (
            <div style={{ marginTop: '12px' }}>
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                onClick={() => send('vote.resolve', { martyrSacrifice: false })}
              >
                {pick(lang, 'Resolve vote', 'สรุปผลโหวต')}
              </button>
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

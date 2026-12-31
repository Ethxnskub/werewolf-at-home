import { useEffect, useState } from 'react';
import { timerRemaining, type Language, type PlayerView } from '../api';
import { pick } from '../i18n';
import { Icon } from '../components/ui';
import { SeatContent } from '../components/Avatar';
import { RadioCards } from '../components/RadioCards';
import { TimerRing } from '../components/TimerRing';

export function DayPanel({ view, lang, send }: { view: PlayerView; lang: Language; send: (event: string, payload?: unknown) => Promise<boolean> }) {
  const day = view.day;
  const [now, setNow] = useState(() => Date.now());
  const [selected, setSelected] = useState('');
  const [pending, setPending] = useState<'second' | 'live' | 'die' | 'nominate' | 'end' | null>(null);
  const [actionError, setActionError] = useState('');
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    setPending(null);
    setActionError('');
  }, [day?.nomination?.id]);
  const act = async (
    key: 'second' | 'live' | 'die' | 'nominate' | 'end',
    event: string,
    payload?: unknown
  ): Promise<boolean> => {
    if (pending) return false;
    setPending(key);
    setActionError('');
    const ok = await send(event, payload);
    if (!ok) {
      setActionError(
        key === 'nominate'
          ? pick(lang, 'That nomination did not go through. Try again.', 'เสนอชื่อไม่สำเร็จ ลองอีกครั้ง')
          : key === 'second'
            ? pick(lang, 'That second did not go through. Try again.', 'รับรองไม่สำเร็จ ลองอีกครั้ง')
            : pick(lang, 'That vote did not go through. Try again.', 'โหวตไม่สำเร็จ ลองอีกครั้ง')
      );
    }
    setPending(null);
    return ok;
  };
  if (!day) {
    return (
      <section className="pl-card">
        <p className="muted">{pick(lang, 'The day has not started yet.', 'ยังไม่เริ่มกลางวัน')}</p>
      </section>
    );
  }
  const remaining = timerRemaining(day, view.phase, now);
  const nom = day.nomination;
  const targets = view.players.filter((p) => p.alive && p.id !== view.you.id && p.id !== nom?.nominee?.id);
  const nameOf = (id: string | undefined | null) => view.players.find((p) => p.id === id)?.name ?? id ?? '?';

  const nominee = nom?.nominee?.name ?? '?';
  const voting = Boolean(nom) && nom?.status !== 'nominated';
  const title = !nom
    ? pick(lang, 'Talk it over', 'พูดคุยกัน')
    : voting
      ? pick(lang, `Vote on ${nominee}`, `โหวต ${nominee}`)
      : pick(lang, `${nominee} is nominated`, `${nominee} ถูกเสนอชื่อ`);
  const subtitle = nom
    ? [
        nom.nominator && `${pick(lang, 'Nominated by', 'เสนอโดย')} ${nom.nominator.name}`,
        nom.seconder && `${pick(lang, 'seconded by', 'รับรองโดย')} ${nom.seconder.name}`
      ]
        .filter(Boolean)
        .join(' · ')
    : day.canNominate
      ? pick(lang, 'When you suspect someone, put their name forward.', 'หากสงสัยใคร ให้เสนอชื่อผู้เล่นคนนั้น')
      : pick(lang, 'Discuss with the village and wait for a nomination.', 'พูดคุยกับทุกคนในหมู่บ้านและรอการเสนอชื่อ');
  const votesCast = nom?.votesCast ?? 0;
  const eligible = Math.max(1, nom?.eligibleCount ?? 1);
  const secondsToSecond = day.nominationDeadline ? Math.max(0, Math.ceil((day.nominationDeadline - now) / 1000)) : null;

  const secondsLeft = secondsToSecond !== null && (
    <span className="tabular"> {pick(lang, `${secondsToSecond}s left.`, `เหลือ ${secondsToSecond} วินาที`)}</span>
  );

  return (
    <section className="pl-card pl-day">
      <div className="pl-day-head">
        <div>
          <h2 className="pl-title">{title}</h2>
          {subtitle && <p className="muted small">{subtitle}</p>}
        </div>
        <TimerRing
          remainingMs={remaining ?? 0}
          totalMs={day.timerTotalMs}
          paused={day.paused}
          label={pick(lang, 'Time remaining', 'เวลาที่เหลือ')}
        />
      </div>
      {day.paused && <p className="pl-banner warn">{pick(lang, 'The timer is paused.', 'หยุดเวลาไว้ชั่วคราว')}</p>}
      {view.message && <p className="pl-banner warn" role="status">{view.message}</p>}
      {view.you.isSilenced && <p className="pl-banner warn">{pick(lang, 'You cannot speak today.', 'วันนี้คุณไม่สามารถพูดได้')}</p>}
      {view.you.isBanished && <p className="pl-banner warn">{pick(lang, 'You are banished and cannot vote.', 'คุณถูกเนรเทศและไม่สามารถโหวตได้')}</p>}

      {nom ? (
        <>
          {!voting && day.canSecond && (
            <>
              <p className="small">
                {pick(lang, 'A second opens the vote for everyone.', 'เมื่อมีผู้รับรอง ทุกคนจะเริ่มโหวตได้')}
                {secondsLeft}
              </p>
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                disabled={pending !== null}
                onClick={() => void act('second', 'nomination.second')}
              >
                {pending === 'second'
                  ? pick(lang, 'Seconding…', 'กำลังรับรอง…')
                  : pick(lang, 'Second the nomination', 'รับรองการเสนอชื่อ')}
              </button>
            </>
          )}
          {!voting && !day.canSecond && (
            <p className="pl-wait-line">
              <span className="wait-dot" aria-hidden="true" />
              <span>
                {pick(lang, 'Waiting for someone to second this nomination.', 'รอผู้รับรองการเสนอชื่อ')}
                {secondsLeft}
              </span>
            </p>
          )}
          {(day.canVoteLive || day.canVoteDie) && !nom.myVote && (
            <div className="ballot" role="group" aria-label={title}>
              <button
                type="button"
                className="ballot-choice"
                data-choice="live"
                disabled={pending !== null || !day.canVoteLive}
                onClick={() => void act('live', 'vote.cast', { choice: 'live' })}
              >
                <Icon name="shield" size={24} />
                <strong>{pending === 'live' ? pick(lang, 'Voting…', 'กำลังโหวต…') : pick(lang, 'Vote live', 'โหวตให้อยู่')}</strong>
                <span>{pick(lang, `${nominee} stays`, `${nominee} อยู่ต่อ`)}</span>
              </button>
              <button
                type="button"
                className="ballot-choice"
                data-choice="die"
                disabled={pending !== null || !day.canVoteDie}
                onClick={() => void act('die', 'vote.cast', { choice: 'die' })}
              >
                <Icon name="leave" size={24} />
                <strong>{pending === 'die' ? pick(lang, 'Voting…', 'กำลังโหวต…') : pick(lang, 'Vote die', 'โหวตให้ตาย')}</strong>
                <span>{pick(lang, `${nominee} is out`, `${nominee} ต้องออก`)}</span>
              </button>
            </div>
          )}
          {nom.myVote && (
            <p className="ballot-cast" data-choice={nom.myVote} role="status">
              <Icon name="check" size={18} />
              {nom.myVote === 'live'
                ? pick(lang, 'You voted live', 'คุณโหวตให้อยู่')
                : pick(lang, 'You voted die', 'คุณโหวตให้ตาย')}
            </p>
          )}
          {voting && (
            <div className="ballot-progress">
              <span className="ballot-progress-track" aria-hidden="true">
                <span style={{ transform: `scaleX(${Math.min(1, votesCast / eligible)})` }} />
              </span>
              <span className="small tabular">
                {pick(lang, `${votesCast} of ${eligible} votes in`, `โหวตแล้ว ${votesCast} จาก ${eligible}`)}
              </span>
              <span className="muted small">
                {pick(
                  lang,
                  'More than half must vote die. Not voting counts as live.',
                  'ต้องมีเสียงโหวตให้ตายเกินครึ่ง หากไม่โหวตจะนับเป็นให้อยู่'
                )}
              </span>
            </div>
          )}
        </>
      ) : day.canNominate ? (
        <>
          <RadioCards
            label={pick(lang, 'Nominate someone', 'เสนอชื่อผู้เล่น')}
            options={targets.map((p) => ({ id: p.id, label: p.name, icon: <SeatContent seatNo={p.seatNo} avatar={p.avatar} /> }))}
            value={selected ? [selected] : []}
            disabled={pending === 'nominate'}
            onChange={(id) => setSelected(selected === id ? '' : id)}
          />
          <div className="pl-actions">
            <button
              type="button"
              className="btn btn-primary btn-lg grow"
              disabled={!selected || pending === 'nominate'}
              onClick={async () => {
                const ok = await act('nominate', 'nomination.make', { nomineeId: selected });
                if (ok) setSelected('');
              }}
            >
              {pending === 'nominate'
                ? pick(lang, 'Nominating…', 'กำลังเสนอชื่อ…')
                : selected
                  ? `${pick(lang, 'Nominate', 'เสนอชื่อ')} ${targets.find((p) => p.id === selected)?.name ?? ''}`.trim()
                  : pick(lang, 'Pick a player to nominate', 'เลือกผู้เล่นที่จะเสนอชื่อ')}
            </button>
          </div>
        </>
      ) : null}

      {!nom && (day.endVote.open || day.endVote.votes > 0) && (
        <div className="end-day-vote">
          <div className="end-day-copy">
            <strong>{pick(lang, 'End the day early?', 'จบกลางวันก่อนเวลา?')}</strong>
            <span key={day.endVote.votes} className="small muted count-pop" role="status">
              {pick(
                lang,
                `${day.endVote.votes} ${day.endVote.votes === 1 ? 'vote' : 'votes'} so far, ${day.endVote.needed} needed`,
                `มี ${day.endVote.votes} เสียง ต้องการ ${day.endVote.needed} เสียง`
              )}
            </span>
          </div>
          {day.endVote.open && (
            <button
              type="button"
              className={`btn ${day.endVote.mine ? 'btn-ghost' : ''}`}
              disabled={pending !== null}
              onClick={() => void act('end', 'day.voteEnd', { end: !day.endVote.mine })}
            >
              {day.endVote.mine ? pick(lang, 'Take back my vote', 'ถอนโหวต') : pick(lang, 'Vote to end the day', 'โหวตจบกลางวัน')}
            </button>
          )}
        </div>
      )}

      {actionError && (
        <p className="pl-banner warn nw-inline-error" role="alert">
          {actionError}
        </p>
      )}

      {day.lastVoteResult && (
        <div className="pl-banner" style={{ marginTop: '12px' }}>
          {pick(lang, 'Last vote', 'ผลโหวตล่าสุด')}:{' '}
          {day.lastVoteResult.eliminated
            ? `${nameOf(day.lastVoteResult.nomineeId)} ${pick(lang, 'was voted out', 'ถูกโหวตให้ออก')}`
            : day.lastVoteResult.princeSurvived
              ? pick(lang, 'The Prince survived', 'เจ้าชายรอดชีวิต')
              : pick(lang, 'No one was removed', 'ไม่มีใครถูกขับออก')}
        </div>
      )}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { timerRemaining, type Language, type PlayerView } from '../api';
import { pick } from '../i18n';
import { MoonMark } from '../components/ui';
import { RadioCards } from '../components/RadioCards';
import { TimerRing } from '../components/TimerRing';

export function DayPanel({ view, lang, send }: { view: PlayerView; lang: Language; send: (event: string, payload?: unknown) => Promise<boolean> }) {
  const day = view.day;
  const [now, setNow] = useState(() => Date.now());
  const [nominee, setNominee] = useState('');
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

  return (
    <section className="pl-card">
      <div className="pl-day-head">
        <div>
          <p className="section-label">{pick(lang, 'Day phase', 'ช่วงกลางวัน')}</p>
          <h2 className="pl-title">
            {pick(lang, 'Day', 'กลางวัน')} {view.round}
          </h2>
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
        <div className="nom-card" style={{ marginTop: '16px' }}>
          <div className="nom-head">
            <div>
              <p className="section-label">{pick(lang, 'Nomination', 'การเสนอชื่อ')}</p>
              <p className="nom-name">{nom.nominee?.name ?? '?'}</p>
              {(nom.nominator || nom.seconder) && (
                <p className="muted small">
                  {nom.nominator ? `${pick(lang, 'by', 'โดย')} ${nom.nominator.name}` : ''}
                  {nom.seconder ? ` · ${pick(lang, 'seconded by', 'รับรองโดย')} ${nom.seconder.name}` : ''}
                </p>
              )}
            </div>
            <div className="nom-meta-pills">
              {nom.eligibleCount !== undefined && (
                <span
                  className={`pill vote-progress ${
                    nom.myVote && (nom.votesCast ?? 0) < nom.eligibleCount ? 'vote-progress-waiting' : ''
                  }`}
                >
                  {nom.votesCast ?? 0}/{nom.eligibleCount} {pick(lang, 'votes cast', 'โหวตแล้ว')}
                </span>
              )}
              {nom.myVote && (
                <span className="pill pill-ok">
                  {pick(lang, 'You voted', 'คุณโหวต')}: {nom.myVote === 'live' ? pick(lang, 'live', 'ให้อยู่') : pick(lang, 'die', 'ให้ตาย')}
                </span>
              )}
            </div>
          </div>
          {nom.status === 'nominated' && day.canSecond && (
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
          )}
          {nom.status === 'nominated' && !day.canSecond && (
            <p className="muted small">{pick(lang, 'Waiting for someone to second this nomination.', 'รอผู้รับรองการเสนอชื่อ')}</p>
          )}
          {(day.canVoteLive || day.canVoteDie) && !nom.myVote && (
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <button
                type="button"
                className="btn btn-primary btn-lg grow"
                disabled={pending !== null || !day.canVoteLive}
                onClick={() => void act('live', 'vote.cast', { choice: 'live' })}
              >
                {pending === 'live' ? pick(lang, 'Voting…', 'กำลังโหวต…') : pick(lang, 'Vote live', 'โหวตให้อยู่')}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-lg grow"
                disabled={pending !== null || !day.canVoteDie}
                onClick={() => void act('die', 'vote.cast', { choice: 'die' })}
              >
                {pending === 'die' ? pick(lang, 'Voting…', 'กำลังโหวต…') : pick(lang, 'Vote die', 'โหวตให้ตาย')}
              </button>
            </div>
          )}
          {nom.myVote && (
            <p className="pl-banner" role="status">
              {pick(lang, 'You voted', 'คุณโหวต')}: {nom.myVote === 'live' ? pick(lang, 'live', 'ให้อยู่') : pick(lang, 'die', 'ให้ตาย')}
            </p>
          )}
        </div>
      ) : day.canNominate ? (
        <div className="stack" style={{ marginTop: '16px' }}>
          <h3 className="pl-title" style={{ fontSize: 'var(--fs-lg)' }}>
            {pick(lang, 'Nominate someone', 'เสนอชื่อผู้เล่น')}
          </h3>
          <RadioCards
            label={pick(lang, 'Nominate someone', 'เสนอชื่อผู้เล่น')}
            options={targets.map((p) => ({ id: p.id, label: p.name, icon: p.seatNo }))}
            value={nominee ? [nominee] : []}
            disabled={pending === 'nominate'}
            onChange={(id) => setNominee(nominee === id ? '' : id)}
          />
          <p className="small muted">
            {nominee
              ? pick(lang, 'Tap the player again to undo your pick.', 'แตะผู้เล่นอีกครั้งเพื่อยกเลิกที่เลือก')
              : pick(lang, 'Tap a player above, then confirm.', 'แตะผู้เล่นด้านบน แล้วกดยืนยัน')}
          </p>
          <button
            type="button"
            className="btn btn-primary btn-lg btn-block"
            disabled={!nominee || pending === 'nominate'}
            onClick={async () => {
              const ok = await act('nominate', 'nomination.make', { nomineeId: nominee });
              if (ok) setNominee('');
            }}
          >
            {pending === 'nominate'
              ? pick(lang, 'Nominating…', 'กำลังเสนอชื่อ…')
              : nominee
                ? `${pick(lang, 'Nominate', 'เสนอชื่อ')} ${targets.find((p) => p.id === nominee)?.name ?? ''}`.trim()
                : pick(lang, 'Nominate', 'เสนอชื่อ')}
          </button>
        </div>
      ) : (
        <div className="empty" style={{ marginTop: '16px' }}>
          <MoonMark size={20} />
          <p>{pick(lang, 'Discuss with the village and wait for a nomination.', 'พูดคุยกับทุกคนในหมู่บ้านและรอการเสนอชื่อ')}</p>
        </div>
      )}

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

import { useEffect, useState, type ReactNode } from 'react';
import { fullName } from '../../shared/accounts';
import type { Language, PlayerDayView, PlayerNominationView, PlayerView } from '../api';
import { SeatContent } from '../components/Avatar';
import { DayRing, SecondsLeft, useSecondsUntil } from '../components/clock';
import { PlayerName } from '../components/PlayerName';
import { RadioCards } from '../components/RadioCards';
import { roleArt } from '../components/RoleCard';
import { Icon } from '../components/ui';
import { lastVoteText, pick } from '../i18n';
import { fullNameFinder } from '../players';
import type { Send } from '../room/useSend';

const TITLE_ID = 'day-title';

type DayAction = 'second' | 'live' | 'die' | 'nominate' | 'end' | 'sacrifice';

/** What the parts of a day share. `pending` is the button that is waiting for the server. */
interface DayProps {
  day: PlayerDayView;
  lang: Language;
  pending: DayAction | null;
  act: (key: DayAction, event: string, payload?: unknown) => Promise<boolean>;
}

function failureText(action: DayAction, lang: Language): string {
  if (action === 'nominate') return pick(lang, 'That nomination did not go through. Try again.', 'เสนอชื่อไม่สำเร็จ ลองอีกครั้ง');
  if (action === 'second') return pick(lang, 'That second did not go through. Try again.', 'รับรองไม่สำเร็จ ลองอีกครั้ง');
  return pick(lang, 'That vote did not go through. Try again.', 'โหวตไม่สำเร็จ ลองอีกครั้ง');
}

/** Talking, nominating and voting. */
export function DayPanel({ view, lang, send }: { view: PlayerView; lang: Language; send: Send }) {
  const { day, you } = view;
  const [pending, setPending] = useState<DayAction | null>(null);
  const [failed, setFailed] = useState<DayAction | null>(null);
  const nomination = day?.nomination;
  useEffect(() => {
    setPending(null);
    setFailed(null);
  }, [nomination?.id]);
  if (!day) return null;

  const act: DayProps['act'] = async (key, event, payload) => {
    if (pending) return false;
    setPending(key);
    setFailed(null);
    const ok = await send(event, payload);
    setFailed(ok ? null : key);
    setPending(null);
    return ok;
  };
  const parts = { day, lang, pending, act };
  const { title, subtitle } = heading(day, lang);

  return (
    <section className="pl-card">
      <div className="pl-day-head">
        <div>
          <h2 id={TITLE_ID} className="pl-title">{title}</h2>
          {subtitle && <p className="muted small">{subtitle}</p>}
        </div>
        <DayRing
          day={day}
          phase={view.phase}
          totalMs={day.timerTotalMs}
          label={pick(lang, 'Time remaining', 'เวลาที่เหลือ')}
        />
      </div>
      {day.paused && <p className="pl-banner warn">{pick(lang, 'The timer is paused.', 'หยุดเวลาไว้ชั่วคราว')}</p>}
      {you.isSilenced && <p className="pl-banner warn">{pick(lang, 'You are silenced today. You can still second a nomination and vote.', 'วันนี้คุณถูกปิดปาก แต่ยังรับรองการเสนอชื่อและโหวตได้')}</p>}
      {you.isBanished && <p className="pl-banner warn">{pick(lang, 'You are banished and cannot vote.', 'คุณถูกเนรเทศและไม่สามารถโหวตได้')}</p>}

      {nomination ? (
        <Nomination {...parts} nomination={nomination} />
      ) : (
        day.canNominate && <Nominate {...parts} targets={view.players.filter((player) => player.alive && player.id !== you.id)} />
      )}
      {!nomination && (day.endVote.open || day.endVote.votes > 0) && <EndDayVote {...parts} />}

      {failed && (
        <p className="pl-banner warn nw-inline-error" role="alert">
          {failureText(failed, lang)}
        </p>
      )}

      {day.lastVoteResult && (
        <div className="pl-banner" style={{ marginTop: '12px' }}>
          {lastVoteText(day.lastVoteResult, fullNameFinder(view.players), lang)}
        </div>
      )}
    </section>
  );
}

function heading({ nomination, canNominate }: PlayerDayView, lang: Language): { title: ReactNode; subtitle: ReactNode } {
  if (!nomination) {
    return {
      title: pick(lang, 'Talk it over', 'พูดคุยกัน'),
      subtitle: canNominate
        ? pick(lang, 'When you suspect someone, put their name forward.', 'หากสงสัยใคร ให้เสนอชื่อผู้เล่นคนนั้น')
        : pick(lang, 'Discuss with the village and wait for a nomination.', 'พูดคุยกับทุกคนในหมู่บ้านและรอการเสนอชื่อ')
    };
  }
  const { nominee, nominator, seconder, status } = nomination;
  const who = <PlayerName {...nominee} />;
  return {
    title:
      status === 'nominated' ? (
        <>{who} {pick(lang, 'is nominated', 'ถูกเสนอชื่อ')}</>
      ) : (
        <>{pick(lang, 'Vote on', 'โหวต')} {who}</>
      ),
    subtitle: (
      <>
        {pick(lang, 'Nominated by', 'เสนอโดย')} <PlayerName {...nominator} />
        {seconder && <> · {pick(lang, 'seconded by', 'รับรองโดย')} <PlayerName {...seconder} /></>}
      </>
    )
  };
}

/** Someone stands accused: first a second is needed, then everyone votes. */
function Nomination({
  day,
  lang,
  pending,
  act,
  nomination: nom
}: DayProps & { nomination: PlayerNominationView }) {
  const voting = nom.status !== 'nominated';
  const nominee = <PlayerName {...nom.nominee} />;
  const { votesCast } = nom;
  const eligible = Math.max(1, nom.eligibleCount);
  const secondsLeft = day.nominationDeadline && <SecondsLeft deadline={day.nominationDeadline} lang={lang} />;
  return (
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
            onClick={() => act('second', 'nomination.second')}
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
        <div className="ballot" role="group" aria-labelledby={TITLE_ID}>
          <button
            type="button"
            className="ballot-choice"
            data-choice="live"
            disabled={pending !== null || !day.canVoteLive}
            onClick={() => act('live', 'vote.cast', { choice: 'live' })}
          >
            <Icon name="shield" size={24} />
            <strong>{pending === 'live' ? pick(lang, 'Voting…', 'กำลังโหวต…') : pick(lang, 'Vote live', 'โหวตให้อยู่')}</strong>
            <span className="ballot-who">{nominee} {pick(lang, 'stays', 'อยู่ต่อ')}</span>
          </button>
          <button
            type="button"
            className="ballot-choice"
            data-choice="die"
            disabled={pending !== null || !day.canVoteDie}
            onClick={() => act('die', 'vote.cast', { choice: 'die' })}
          >
            <Icon name="leave" size={24} />
            <strong>{pending === 'die' ? pick(lang, 'Voting…', 'กำลังโหวต…') : pick(lang, 'Vote die', 'โหวตให้ตาย')}</strong>
            <span className="ballot-who">{nominee} {pick(lang, 'is out', 'ต้องออก')}</span>
          </button>
        </div>
      )}
      {day.sacrifice && <Sacrifice nominee={nominee} offered={day.sacrifice.offered} lang={lang} pending={pending} act={act} />}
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
  );
}

/** Only the Martyr sees this. */
function Sacrifice({ nominee, offered, lang, pending, act }: Pick<DayProps, 'lang' | 'pending' | 'act'> & { nominee: ReactNode; offered: boolean }) {
  return (
    <section className="martyr-offer" data-offered={offered || undefined} aria-label={pick(lang, 'You are the Martyr', 'คุณคือผู้เสียสละ')}>
      <img src={roleArt('martyr', 'small')!} alt="" />
      <div className="martyr-offer-copy" role="status">
        <strong>
          {offered ? pick(lang, 'You die in place of', 'คุณจะตายแทน') : pick(lang, 'Die in place of', 'ยอมตายแทน')}{' '}
          <span className="whole-name">{nominee}</span>
          {!offered && pick(lang, '?', ' ไหม?')}
        </strong>
        <span className="small muted">
          {offered
            ? pick(lang, 'Only if the vote passes. Only you see this.', 'เฉพาะเมื่อโหวตผ่าน มีเพียงคุณที่เห็นข้อความนี้')
            : pick(lang, 'You are the Martyr. Only you see this.', 'คุณคือผู้เสียสละ มีเพียงคุณที่เห็นข้อความนี้')}
        </span>
      </div>
      <button
        type="button"
        className="btn btn-block"
        aria-pressed={offered}
        disabled={pending !== null}
        onClick={() => act('sacrifice', 'vote.sacrifice', { offered: !offered })}
      >
        {offered ? pick(lang, 'Take it back', 'เปลี่ยนใจ') : pick(lang, 'Take their place', 'ตายแทน')}
      </button>
    </section>
  );
}

function Nominate({ day, lang, pending, act, targets }: DayProps & { targets: PlayerView['players'] }) {
  const [selected, setSelected] = useState('');
  const waiting = day.nominateAfter !== null;
  const seconds = useSecondsUntil(day.nominateAfter);
  return (
    <>
      <RadioCards
        label={pick(lang, 'Nominate someone', 'เสนอชื่อผู้เล่น')}
        options={targets.map((p) => ({ id: p.id, label: fullName(p), icon: <SeatContent seatNo={p.seatNo} avatar={p.avatar} /> }))}
        value={selected ? [selected] : []}
        disabled={pending === 'nominate'}
        onChange={(id) => setSelected(selected === id ? '' : id)}
      />
      <div className="pl-actions">
        <button
          type="button"
          className="btn btn-primary btn-lg grow"
          disabled={!selected || waiting || pending === 'nominate'}
          onClick={async () => {
            if (await act('nominate', 'nomination.make', { nomineeId: selected })) setSelected('');
          }}
        >
          {pending === 'nominate'
            ? pick(lang, 'Nominating…', 'กำลังเสนอชื่อ…')
            : waiting
              ? pick(lang, `You can nominate again in ${seconds} s`, `เสนอชื่อได้อีกครั้งใน ${seconds} วินาที`)
              : selected
                ? `${pick(lang, 'Nominate', 'เสนอชื่อ')} ${fullNameFinder(targets)(selected)}`
                : pick(lang, 'Pick a player to nominate', 'เลือกผู้เล่นที่จะเสนอชื่อ')}
        </button>
      </div>
    </>
  );
}

/** One part for each vote it takes, after 21st.dev "Segmented Progress Pill Stepper" by @shadcnspace (id 28550). */
function VoteMeter({ votes, needed }: { votes: number; needed: number }) {
  return (
    <span className="vote-meter" aria-hidden="true">
      {Array.from({ length: needed }, (_, index) => (
        <span key={index} data-on={index < votes || undefined} />
      ))}
    </span>
  );
}

function EndDayVote({ day: { endVote }, lang, pending, act }: DayProps) {
  return (
    <div className="end-day-vote">
      <div className="end-day-copy">
        <strong>{pick(lang, 'End the day early?', 'จบกลางวันก่อนเวลา?')}</strong>
        <span key={endVote.votes} className="small muted count-pop" role="status">
          {pick(
            lang,
            `${endVote.votes} ${endVote.votes === 1 ? 'vote' : 'votes'} so far, ${endVote.needed} needed`,
            `มี ${endVote.votes} เสียง ต้องการ ${endVote.needed} เสียง`
          )}
        </span>
        <VoteMeter votes={endVote.votes} needed={endVote.needed} />
      </div>
      {endVote.open && (
        <button
          type="button"
          className={`btn ${endVote.mine ? 'btn-ghost' : ''}`}
          disabled={pending !== null}
          onClick={() => act('end', 'day.voteEnd', { end: !endVote.mine })}
        >
          {endVote.mine ? pick(lang, 'Take back my vote', 'ถอนโหวต') : pick(lang, 'Vote to end the day', 'โหวตจบกลางวัน')}
        </button>
      )}
    </div>
  );
}

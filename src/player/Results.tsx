import { useState, type ReactNode } from 'react';
import type { Language, PlayerView, SocketAuth } from '../api';
import { everyoneIn, groupLogByRound, keyVotesFromLog, keyVoteOutcomeLabel } from '../gameLog';
import { pick, winnerLabel } from '../i18n';
import { fullNameFinder, withPictures } from '../players';
import { Icon, MoonMark } from '../components/ui';
import { EventTimeline } from '../components/EventTimeline';
import { SegmentedTabs } from '../components/SegmentedTabs';
import { EmberBurst } from '../components/motion';
import { WinnerConfetti } from '../components/Confetti';
import { Awards } from '../components/Awards';
import { StatsButton } from '../components/StatsDialog';
import { GameStory } from '../components/GameStory';
import { RoleReveal } from '../components/RoleReveal';
import { endSections, SectionNav } from '../components/SectionNav';

type ResultTab = 'votes' | 'log';

/** `hold` keeps the celebration back until the final vote has been announced. */
export function Results({
  view,
  lang,
  hold = false,
  auth,
  children
}: {
  view: PlayerView;
  lang: Language;
  hold?: boolean;
  auth: SocketAuth;
  children?: ReactNode;
}) {
  const [tab, setTab] = useState<ResultTab>('votes');
  const game = view.game;
  if (!game) return null;
  const won = game.winnerPlayerIds.includes(view.you.id);
  const log = game.log ?? [];
  const nameOf = fullNameFinder(everyoneIn(log, view.players));
  const rounds = groupLogByRound(log);
  const keyVotes = keyVotesFromLog(log, nameOf, lang);
  const timeLabel = (at: number) =>
    new Date(at).toLocaleTimeString(lang === 'th' ? 'th-TH' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
  const roundTitle = (round: number) =>
    round === 0 ? pick(lang, 'Setup', 'ตั้งค่า') : pick(lang, `Round ${round}`, `รอบที่ ${round}`);
  return (
    <>
      {!hold && (
        <>
          <EmberBurst winner={game.winner} />
          <WinnerConfetti winner={game.winner} />
        </>
      )}
      <section className="pl-result-hero">
        <p className="eyebrow">{pick(lang, 'Game over', 'จบเกม')}</p>
        <h1>{winnerLabel(game.winner, lang)}</h1>
        <p className="muted">{lang === 'th' ? game.endedReasonTh ?? game.endedReasonEn : game.endedReasonEn ?? game.endedReasonTh}</p>
        <p className="result-outcome" data-won={won || undefined}>
          <Icon name={won ? 'check' : 'moon'} size={18} />
          {won
            ? pick(lang, 'You won this game.', 'คุณชนะเกมนี้')
            : pick(lang, 'Your team did not win this time.', 'ฝ่ายของคุณไม่ได้ชนะในเกมนี้')}
        </p>
        <StatsButton auth={auth} lang={lang} />
      </section>
      <SectionNav label={pick(lang, 'Parts of this page', 'ส่วนต่าง ๆ ของหน้านี้')} sections={[...endSections(lang), { id: 'end-details', label: pick(lang, 'Votes', 'โหวต') }]} />
      <RoleReveal id="end-cards" players={withPictures(game.allRoles, view.players)} winnerIds={game.winnerPlayerIds} youId={view.you.id} lang={lang} hold={hold} />
      <GameStory id="end-story" log={log} cast={game.allRoles} lang={lang} />
      <Awards id="end-awards" awards={game.awards} lang={lang} nameOf={nameOf} youId={view.you.id} />
      {children}
      <section id="end-details" className="pl-card result-details">
        <SegmentedTabs
          label={pick(lang, 'Game details', 'รายละเอียดเกม')}
          idPrefix="result"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'votes', label: pick(lang, 'Votes', 'โหวต') },
            { value: 'log', label: pick(lang, 'Log', 'บันทึก') }
          ]}
        />
        <div id={`result-panel-${tab}`} role="tabpanel" aria-labelledby={`result-tab-${tab}`}>
          {tab === 'votes' &&
            (keyVotes.length > 0 ? (
              <ol className="vote-summary">
                {keyVotes.map((vote) => (
                  <li key={vote.id} className="vote-summary-item">
                    <span className="vote-round">{roundTitle(vote.round)}</span>
                    <div className="grow">
                      <strong>{vote.nomineeName}</strong>
                      <p className="small muted">
                        {pick(
                          lang,
                          `${vote.die} to banish · ${vote.live} to keep (weight ${vote.total})`,
                          `${vote.die} โหวตให้ออก · ${vote.live} โหวตให้อยู่ (น้ำหนัก ${vote.total})`
                        )}
                      </p>
                    </div>
                    {vote.outcome !== 'none' && (
                      <span className="pill">
                        {keyVoteOutcomeLabel(vote, lang)}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <div className="empty">
                <MoonMark size={20} />
                <p>{pick(lang, 'The village never held a vote.', 'หมู่บ้านไม่ได้โหวตเลย')}</p>
              </div>
            ))}
          {tab === 'log' &&
            (log.length === 0 ? (
              <div className="empty">
                <MoonMark size={20} />
                <p>{pick(lang, 'No events were logged for this game.', 'ไม่มีบันทึกเหตุการณ์ในเกมนี้')}</p>
              </div>
            ) : (
              <div
                className="game-log"
                tabIndex={0}
                aria-label={pick(lang, 'Scrollable game log by round', 'บันทึกเกมเลื่อนได้ แบ่งตามรอบ')}
              >
                <EventTimeline groups={rounds} lang={lang} nameOf={nameOf} groupTitle={roundTitle} timeLabel={timeLabel} />
              </div>
            ))}
        </div>
      </section>
    </>
  );
}

import { useState, type ReactNode } from 'react';
import type { Language, PlayerView, SocketAuth } from '../api';
import {
  groupLogByRound,
  keyVotesFromLog,
  keyVoteOutcomeLabel,
  pick,
  teamLabel,
  winnerLabel
} from '../i18n';
import { Icon, MoonMark } from '../components/ui';
import { EventTimeline } from '../components/EventTimeline';
import { SegmentedTabs } from '../components/SegmentedTabs';
import { EmberBurst } from '../components/motion';
import { WinnerConfetti } from '../components/Confetti';
import { Awards } from '../components/Awards';
import { StatsButton } from '../components/StatsDialog';
import { roleDefinition } from '../../shared/roles';
import { roleArt } from '../components/RoleCard';

type ResultTab = 'roles' | 'votes' | 'log';
type ResultTeam = 'village' | 'wolf' | 'vampire' | 'solo';
const RESULT_TEAMS: ResultTeam[] = ['village', 'wolf', 'vampire', 'solo'];

function resultTeam(roleKey?: string | null): ResultTeam {
  const team = roleDefinition(roleKey ?? '')?.team;
  return team === 'wolf' || team === 'vampire' || team === 'solo' ? team : 'village';
}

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
  const [tab, setTab] = useState<ResultTab>('roles');
  const game = view.game;
  if (!game) return null;
  const winnerIds = new Set(game.winnerPlayerIds ?? []);
  const won = winnerIds.has(view.you.id);
  const roles = [...(game.allRoles ?? [])].sort((a, b) => a.seatNo - b.seatNo);
  const roleGroups = RESULT_TEAMS.map((team) => ({
    team,
    roles: roles.filter((role) => resultTeam(role.roleKey) === team)
  })).filter((group) => group.roles.length > 0);
  const ownRole = roleDefinition(view.you.roleKey ?? '');
  const ownArt = roleArt(view.you.roleKey, 'small');
  const ownRoleName =
    (lang === 'th' ? view.you.roleNameTh ?? view.you.roleNameEn : view.you.roleNameEn ?? view.you.roleNameTh) ??
    pick(lang, 'Unknown role', 'ไม่ทราบบทบาท');
  const roleLabelFor = (roleNameEn?: string | null, roleNameTh?: string | null) =>
    (lang === 'th' ? roleNameTh ?? roleNameEn : roleNameEn ?? roleNameTh) ?? '?';
  const log = game.log ?? [];
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? id;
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
        <p className="small" style={{ marginTop: '12px' }}>
          {pick(lang, 'Winners', 'ผู้ชนะ')}:{' '}
          {(game.winnerPlayerIds ?? []).length
            ? (game.winnerPlayerIds ?? []).map((id) => nameOf(id)).join(', ')
            : pick(lang, 'No winners recorded for this game.', 'ไม่มีผู้ชนะในเกมนี้')}
        </p>
        {view.you.roleKey && (
          <div className={`result-my-card ${won ? 'is-winner' : ''}`}>
            <div className="result-my-art">
              {ownArt ? (
                <img src={ownArt} alt="" />
              ) : (
                <MoonMark size={26} />
              )}
            </div>
            <div className="result-my-copy">
              <span className="section-label">{pick(lang, 'Your card', 'การ์ดของคุณ')}</span>
              <strong>{ownRoleName}</strong>
              <span className="small muted">
                {teamLabel(view.you.team ?? ownRole?.team, lang)} · {pick(lang, 'Seat', 'ที่นั่ง')} {view.you.seatNo}
              </span>
            </div>
            {won && <span className="pill pill-ok result-my-win">{pick(lang, 'Winner', 'ผู้ชนะ')}</span>}
          </div>
        )}
        <StatsButton auth={auth} lang={lang} />
      </section>
      <Awards awards={game.awards} lang={lang} nameOf={nameOf} />
      {children}
      <section className="pl-card result-details">
        <SegmentedTabs
          label={pick(lang, 'Game details', 'รายละเอียดเกม')}
          idPrefix="result"
          value={tab}
          onChange={setTab}
          items={[
            { value: 'roles', label: pick(lang, 'Roles', 'บทบาท') },
            { value: 'votes', label: pick(lang, 'Votes', 'โหวต') },
            { value: 'log', label: pick(lang, 'Log', 'บันทึก') }
          ]}
        />
        <div id={`result-panel-${tab}`} role="tabpanel" aria-labelledby={`result-tab-${tab}`}>
          {tab === 'roles' &&
            (roleGroups.length > 0 ? (
              <div className="result-teams">
                {roleGroups.map((group) => {
                  const groupWon = group.roles.some((role) => winnerIds.has(role.id));
                  return (
                    <div key={group.team} className={`result-team ${groupWon ? 'is-winner' : ''}`}>
                      <div className="result-team-head">
                        <h4>{teamLabel(group.team, lang)}</h4>
                        <span className="pill">{group.roles.length}</span>
                      </div>
                      <ul className="result-role-grid">
                        {group.roles.map((r) => {
                          const art = roleArt(r.roleKey, 'small');
                          const isYou = r.id === view.you.id;
                          const isWinner = winnerIds.has(r.id);
                          return (
                            <li
                              key={r.id}
                              className={`result-role-card ${r.alive ? '' : 'dead'} ${isYou ? 'is-you' : ''} ${
                                isWinner ? 'is-winner' : ''
                              }`}
                            >
                              <div className="result-role-art">
                                {art ? <img src={art} alt="" loading="lazy" /> : <MoonMark size={22} />}
                                {isYou && <span className="result-role-flag you">{pick(lang, 'You', 'คุณ')}</span>}
                                {!r.alive && <span className="result-role-flag dead">{pick(lang, 'Dead', 'ตาย')}</span>}
                              </div>
                              <div className="result-role-info">
                                <span className="result-role-seat">{pick(lang, 'Seat', 'ที่นั่ง')} {r.seatNo}</span>
                                <strong>{r.name}</strong>
                                <span>{roleLabelFor(r.roleNameEn, r.roleNameTh)}</span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="empty">
                <MoonMark size={20} />
                <p>{pick(lang, 'No roles were recorded for this game.', 'ไม่มีบันทึกบทบาทในเกมนี้')}</p>
              </div>
            ))}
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
                      <span className={`pill ${vote.outcome === 'eliminated' ? 'pill-danger' : ''}`}>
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

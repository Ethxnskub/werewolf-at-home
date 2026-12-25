import type { Language, PlayerView } from '../api';
import {
  groupLogByRound,
  keyVotesFromLog,
  keyVoteOutcomeLabel,
  logEntryText,
  pick,
  teamLabel,
  winnerLabel
} from '../i18n';
import { MoonMark } from '../components/ui';
import { EmberBurst } from '../components/motion';
import { roleDefinition } from '../../shared/roles';
import { roleArt } from './RoleSheet';

type ResultTeam = 'village' | 'wolf' | 'vampire' | 'solo';
const RESULT_TEAMS: ResultTeam[] = ['village', 'wolf', 'vampire', 'solo'];

function resultTeam(roleKey?: string | null): ResultTeam {
  const team = roleDefinition(roleKey ?? '')?.team;
  return team === 'wolf' || team === 'vampire' || team === 'solo' ? team : 'village';
}

export function Results({ view, lang }: { view: PlayerView; lang: Language }) {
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
  const ownArt = roleArt(view.you.roleKey);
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
      <EmberBurst winner={game.winner} />
      <section className="pl-result-hero">
        <p className="eyebrow">{pick(lang, 'Game over', 'จบเกม')}</p>
        <h1>{winnerLabel(game.winner, lang)}</h1>
        <p className="muted">{lang === 'th' ? game.endedReasonTh ?? game.endedReasonEn : game.endedReasonEn ?? game.endedReasonTh}</p>
        {won ? (
          <span className="ok">{pick(lang, 'You won this game.', 'คุณชนะเกมนี้')}</span>
        ) : (
          <p className="muted small" style={{ marginTop: '12px' }}>
            {pick(lang, 'Your team did not win this time.', 'ฝ่ายของคุณไม่ได้ชนะในเกมนี้')}
          </p>
        )}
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
      </section>
      {keyVotes.length > 0 && (
        <section className="pl-card" aria-label={pick(lang, 'Key votes', 'ผลโหวตสำคัญ')}>
          <h3 className="section-label" style={{ marginBottom: '12px' }}>
            {pick(lang, 'Key votes', 'ผลโหวตสำคัญ')}
          </h3>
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
        </section>
      )}
      <section className="pl-card">
        <h3 className="section-label" style={{ marginBottom: '12px' }}>
          {pick(lang, 'All roles', 'บทบาททั้งหมด')}
        </h3>
        {roleGroups.length > 0 ? (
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
                      const art = roleArt(r.roleKey);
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
        )}
      </section>
      <section className="pl-card">
        <details open>
          <summary className="section-label" style={{ marginBottom: '12px', cursor: 'pointer' }}>
            {pick(lang, 'Game log', 'บันทึกเกม')} ({log.length})
          </summary>
          {log.length === 0 ? (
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
              {rounds.map((group) => (
                <div key={group.round} className="log-group">
                  <p className="log-group-title">{roundTitle(group.round)}</p>
                  <ol className="log-group-list">
                    {group.entries.map((entry) => (
                      <li key={entry.id} className="log-line small">
                        <span className="log-time">{timeLabel(entry.at)}</span>
                        <span>{logEntryText(entry, nameOf, lang)}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </details>
      </section>
    </>
  );
}

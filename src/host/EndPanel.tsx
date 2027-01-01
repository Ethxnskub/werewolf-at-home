import { roleDefinition } from '../../shared/roles';
import { MODERATOR_ID } from '../../shared/constants';
import type { Language, ModeratorView, SocketAuth } from '../api';
import { Seat } from '../components/Avatar';
import { pick, winnerLabel } from '../i18n';
import { Icon } from '../components/ui';
import { EmberBurst } from '../components/motion';
import { WinnerConfetti } from '../components/Confetti';
import { Awards } from '../components/Awards';
import { LobbyChat } from '../components/Chat';
import { StatsButton } from '../components/StatsDialog';
import { bySeat, nameFinder, roleNameOf } from '../players';
import type { Send } from '../room/useSend';
import { TalkRing } from '../voice/speaking';
import { TimerSettings } from './TimerSettings';
import { NextGamePanel } from './NextGamePanel';
import { Panel } from './Panel';
import { ReconnectRequests } from './ReconnectRequests';

export function EndPanel({
  view,
  lang,
  send,
  auth
}: {
  view: ModeratorView;
  lang: Language;
  send: Send;
  auth: SocketAuth;
}) {
  const players = bySeat(view.players);
  const winners = new Set(view.winnerPlayerIds);
  const nameOf = nameFinder(view.players);
  const roleTotal = Object.values(view.roleCounts).reduce((sum, n) => sum + n, 0);
  const needsSetup = view.spectators.length > 0 || roleTotal !== players.length;
  return (
    <div className="host-grid">
      <EmberBurst winner={view.winner} />
      <WinnerConfetti winner={view.winner} />
      <section className="winner-banner">
        <p className="eyebrow">{pick(lang, 'Game over', 'จบเกม')}</p>
        <h1>{winnerLabel(view.winner, lang)}</h1>
        {view.endedReasonEn && <p className="muted">{pick(lang, view.endedReasonEn, view.endedReasonTh ?? view.endedReasonEn)}</p>}
        <p>
          <span className="section-label">{pick(lang, 'Winners', 'ผู้ชนะ')}</span>
          <br />
          {view.winnerPlayerIds.length > 0
            ? view.winnerPlayerIds.map(nameOf).join(', ')
            : pick(lang, 'No winners recorded for this game.', 'ไม่มีผู้ชนะในเกมนี้')}
        </p>
        {players.length > 0 && players.every((p) => !p.alive) && (
          <p className="small muted">
            {pick(lang, 'No players are left alive. Every seat is out.', 'ไม่มีผู้เล่นเหลืออยู่ ทุกที่นั่งออกจากเกมแล้ว')}
          </p>
        )}
        <div className="winner-actions">
          {!needsSetup && (
            <button type="button" className="btn btn-primary btn-lg" onClick={() => send('game.playAgain')}>
              {pick(lang, 'Play again', 'เล่นอีกครั้ง')}
              <Icon name="arrow-right" size={18} className="arrow" />
            </button>
          )}
          <StatsButton auth={auth} lang={lang} canDelete className="btn btn-lg" />
        </div>
      </section>
      <div className="col">
        <Awards
          awards={view.awards}
          lang={lang}
          nameOf={nameOf}
          className="panel"
        />
        <ReconnectRequests requests={view.reconnectRequests} lang={lang} send={send} />
        {needsSetup && <NextGamePanel view={view} lang={lang} send={send} />}
        <Panel
          title={pick(lang, 'Roles', 'บทบาททั้งหมด')}
          badge={
            <span className="pill">
              {winners.size} {pick(lang, 'won', 'คนชนะ')}
            </span>
          }
        >
          <ul className="list player-list">
            {players.map((p) => (
              <li key={p.id} className={`list-item one-line ${p.alive ? '' : 'dead'}`}>
                <TalkRing id={p.id} />
                <Seat player={p} />
                <span className="grow name" title={p.name}>{p.name}</span>
                <span className={`pill one-line-role role-pill team-${roleDefinition(p.role ?? '')?.team ?? 'village'}`}>
                  {roleNameOf(p, lang)}
                </span>
                {!p.alive && <span className="pill">{pick(lang, 'Dead', 'เสียชีวิต')}</span>}
                <span className="player-won">
                  {winners.has(p.id) && <Icon name="check" size={16} />}
                  {winners.has(p.id) && <span className="sr-only">{pick(lang, 'Winner', 'ผู้ชนะ')}</span>}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <div className="col">
        <LobbyChat chat={view.lobbyChat} lang={lang} youId={MODERATOR_ID} send={send} className="panel" />
        <Panel title={pick(lang, 'Timers for the next game', 'เวลาสำหรับเกมถัดไป')}>
          <TimerSettings settings={view.settings} lang={lang} send={send} />
        </Panel>
      </div>
    </div>
  );
}

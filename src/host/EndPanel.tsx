import { MODERATOR_ID } from '../../shared/constants';
import type { Language, ModeratorView, SocketAuth } from '../api';
import { pick, winnerLabel } from '../i18n';
import { Icon } from '../components/ui';
import { EmberBurst } from '../components/motion';
import { WinnerConfetti } from '../components/Confetti';
import { Awards } from '../components/Awards';
import { ChatPanel, quickReplies } from '../components/Chat';
import { GameStory } from '../components/GameStory';
import { RoleReveal } from '../components/RoleReveal';
import { endSections, SectionNav } from '../components/SectionNav';
import { StatsButton } from '../components/StatsDialog';
import { bySeat, fullNameFinder } from '../players';
import type { Send } from '../room/useSend';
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
  const nameOf = fullNameFinder(view.players);
  const cast = players.map(({ id, name, username, role, dealtKey }) => ({ id, name, username, roleKey: role ?? '', dealtKey: dealtKey ?? role ?? '' }));
  const roleTotal = Object.values(view.roleCounts).reduce((sum, n) => sum + n, 0);
  const needsSetup = view.spectators.length > 0 || roleTotal !== players.length;
  return (
    <>
      <SectionNav
        label={pick(lang, 'Parts of this page', 'ส่วนต่าง ๆ ของหน้านี้')}
        sections={[...endSections(lang), { id: 'end-timers', label: pick(lang, 'Timers', 'เวลา') }, { id: 'end-log', label: pick(lang, 'Log', 'บันทึก') }]}
      />
      <div className="host-grid">
        <EmberBurst winner={view.winner} />
        <WinnerConfetti winner={view.winner} />
        <section className="winner-banner">
          <p className="eyebrow">{pick(lang, 'Game over', 'จบเกม')}</p>
          <h1>{winnerLabel(view.winner, lang)}</h1>
          {view.endedReasonEn && <p className="muted">{pick(lang, view.endedReasonEn, view.endedReasonTh ?? view.endedReasonEn)}</p>}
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
            <button type="button" className="btn btn-lg" onClick={() => void send('game.toLobby')}>
              <Icon name="users" size={18} />
              {pick(lang, 'Back to the lobby', 'กลับห้องรอ')}
            </button>
            <StatsButton auth={auth} lang={lang} canDelete className="btn btn-lg" />
          </div>
        </section>
        <RoleReveal
          id="end-cards"
          players={players.map((player) => ({ ...player, roleKey: player.role ?? '' }))}
          winnerIds={view.winnerPlayerIds}
          lang={lang}
          className="panel"
        />
        <GameStory id="end-story" log={view.log} cast={cast} lang={lang} className="panel" />
        <div className="col">
          <Awards
            id="end-awards"
            awards={view.awards}
            lang={lang}
            nameOf={nameOf}
            className="panel"
          />
          <ReconnectRequests requests={view.reconnectRequests} lang={lang} send={send} />
          {needsSetup && (
            <div id="end-next">
              <NextGamePanel view={view} lang={lang} send={send} />
            </div>
          )}
        </div>
        <div className="col">
          <ChatPanel
            id="end-chat"
            chat={view.chat}
            lang={lang}
            youId={MODERATOR_ID}
            send={send}
            quick={quickReplies('ended', 'moderator', lang)}
            className="panel"
          />
          <Panel id="end-timers" title={pick(lang, 'Timers for the next game', 'เวลาสำหรับเกมถัดไป')}>
            <TimerSettings settings={view.settings} lang={lang} send={send} />
          </Panel>
        </div>
      </div>
    </>
  );
}

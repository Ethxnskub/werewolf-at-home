import { useEffect, useState } from 'react';
import { MODERATOR_ID } from '../../../shared/constants';
import type { Language, ModeratorView } from '../../api';
import { ChatPanel, useUnread } from '../../components/Chat';
import { TabBar } from '../../components/TabBar';
import { Icon } from '../../components/ui';
import { useSecondTap } from '../../hooks';
import { phaseWord, pick } from '../../i18n';
import { bySeat } from '../../players';
import type { Send } from '../../room/useSend';
import { DayPanel } from '../DayPanel';
import { DeathSummaries } from '../DeathSummaries';
import { EventLog } from '../EventLog';
import { AutoNotice } from '../PlayAlong';
import { ReconnectRequests } from '../ReconnectRequests';
import { RoleSeenPanel, showsRoleSeen } from '../RoleSeenPanel';
import { SpectatorsPanel, spectatorsWaiting } from '../SpectatorsPanel';
import { DawnReview } from './DawnReview';
import { HunterShot, TeenageWerewolf, VampireMark } from './Decisions';
import { NightConsole } from './NightConsole';
import { PlayersPanel } from './PlayersPanel';

/**
 * Everything for running a game: two columns on a wide screen, four tabs on a phone. A game
 * that runs itself leaves only what a moderator who plays along may see and do.
 */
export function ConsolePanel({ view, lang, send }: { view: ModeratorView; lang: Language; send: Send }) {
  const { phase, night, day, pendingHunterShot, pendingVampireKill } = view;
  const auto = Boolean(view.settings.auto);
  const players = bySeat(view.players);
  const [tab, setTab] = useState<'game' | 'players' | 'chat' | 'log'>('game');
  const unread = useUnread(view.chat?.messages, MODERATOR_ID, view.roomCode, tab === 'chat');
  useEffect(() => setTab('game'), [phase, view.round, pendingHunterShot?.hunterId]);
  const begin = useSecondTap();
  const startNight = () => {
    if (begin.press(true)) void send('game.beginNight');
  };

  const inNight = phase === 'NIGHT' || phase === 'DAWN_REVIEW';
  const deaths = inNight ? night?.resolved?.deaths : undefined;
  const teen = players.find((player) => player.alive && player.role === 'teenage_werewolf');
  const requests = view.reconnectRequests.length + view.spectators.filter((s) => s.connected && s.access === 'pending').length;
  const spectators = <SpectatorsPanel spectators={view.spectators} lang={lang} send={send} />;
  // Waiting for a decision goes to the top; otherwise it stays below the players.
  const askSpectators = spectatorsWaiting(view.spectators);

  return (
    <>
      <div className="host-grid" data-tab={tab}>
        <div className="col">
          {auto && <AutoNotice view={view} lang={lang} />}
          {/* Everything else waits for this. */}
          {pendingHunterShot && !auto && <HunterShot shot={pendingHunterShot} players={players} lang={lang} send={send} />}
          {phase === 'DEALING' && (
            <RoleSeenPanel players={players} lang={lang} send={send}>
              <div className="role-seen-actions">
                <p className="small muted">
                  {pick(
                    lang,
                    'The night starts by itself once everyone has seen their card. You can also start it now.',
                    'กลางคืนจะเริ่มเองเมื่อทุกคนดูการ์ดแล้ว หรือคุณจะเริ่มตอนนี้เลยก็ได้'
                  )}
                </p>
                <button type="button" className="btn btn-primary" onClick={startNight}>
                  {begin.armed
                    ? pick(lang, 'Start without them?', 'เริ่มโดยไม่รอ?')
                    : pick(lang, 'Start the night now', 'เริ่มกลางคืนเลย')}
                  <Icon name="arrow-right" size={16} className="arrow" />
                </button>
              </div>
            </RoleSeenPanel>
          )}
          {night && deaths && (
            // Starts over when the server's list changes, and keeps unsaved edits until then.
            <DawnReview key={deaths.join()} night={night} saved={deaths} dawn={view.dawn} players={players} lang={lang} send={send} />
          )}
          <DeathSummaries view={view} lang={lang} />
          {inNight && night && <NightConsole view={view} night={night} lang={lang} send={send} />}
          {day && <DayPanel view={view} day={day} lang={lang} send={send} />}
          {pendingVampireKill && <VampireMark targetName={pendingVampireKill.targetName} lang={lang} />}
          {!auto && <EventLog view={view} lang={lang} send={send} defaultOpen shown={tab === 'log'} />}
        </div>

        <div className="col">
          <ReconnectRequests requests={view.reconnectRequests} lang={lang} send={send} />
          {askSpectators && spectators}
          {/* Once everyone has seen their card there is nothing left to watch. */}
          {phase !== 'DEALING' && showsRoleSeen(view) && players.some((player) => !player.ready) && (
            <RoleSeenPanel players={players} lang={lang} send={send} />
          )}
          <PlayersPanel auto={auto} players={players} lang={lang} send={send} />
          <ChatPanel chat={view.chat} lang={lang} youId={MODERATOR_ID} send={send} shown={tab === 'chat'} className="panel" />
          {!askSpectators && spectators}
          {teen && <TeenageWerewolf player={teen} phase={phase} lang={lang} send={send} />}
        </div>
      </div>
      <TabBar
        label={pick(lang, 'Console sections', 'ส่วนของคอนโซล')}
        value={tab}
        onChange={setTab}
        items={[
          { value: 'game', label: phaseWord(phase, lang), icon: phase === 'VOTING' ? 'vote' : phase === 'DAY' ? 'sun' : 'moon' },
          {
            value: 'players',
            label: pick(lang, 'Players', 'ผู้เล่น'),
            icon: 'users',
            badge: requests,
            badgeLabel: pick(lang, 'waiting for you', 'รอคุณตัดสินใจ')
          },
          { value: 'chat', label: pick(lang, 'Chat', 'แชท'), icon: 'chat', badge: unread, badgeLabel: pick(lang, 'new messages', 'ข้อความใหม่') },
          ...(auto ? [] : [{ value: 'log' as const, label: pick(lang, 'Log', 'บันทึก'), icon: 'list' as const }])
        ]}
      />
    </>
  );
}

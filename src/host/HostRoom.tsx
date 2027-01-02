import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Language, ModeratorView } from '../api';
import { PhaseCurtain } from '../components/motion';
import { toast, ToastViewport } from '../components/Toast';
import { MoonMark } from '../components/ui';
import { useSecondTap } from '../hooks';
import { phaseBannerText, pick } from '../i18n';
import { ConnectingCard } from '../room/RoomStatus';
import { useBackGuard, usePhaseBanner, useRoom, useScrollToTop, whileChanging } from '../room/useRoom';
import { useLeavers } from '../room/useLeavers';
import { useScreenAwake } from '../room/useScreenAwake';
import { AwayNotice } from '../components/AwayNotice';
import { useSend, type Send } from '../room/useSend';
import { momentOf, useGameSounds, useLastSeconds } from '../sound';
import { storage } from '../storage';
import { BackDialog } from './BackDialog';
import { ConsolePanel } from './console/ConsolePanel';
import { EndPanel } from './EndPanel';
import { EventLog } from './EventLog';
import { InviteDialog } from './InviteDialog';
import { LobbyPanel } from './LobbyPanel';
import { usePlayAlong } from './PlayAlong';
import { RoomBar, WaitingRoomBar } from './RoomBar';
import { VoicePanel } from './VoicePanel';

const reportError = (message: string) => toast.error(message, { key: 'host', duration: 6000 });

/** The moderator's console for one room. */
export function HostRoom({ code, lang }: { code: string; lang: Language }) {
  const navigate = useNavigate();
  const moderatorSession = storage.getModeratorToken() ?? '';
  const auth = useMemo(() => ({ code, moderatorSession }), [code, moderatorSession]);
  const { view, late, changing, online, departure, act } = useRoom<ModeratorView>(moderatorSession ? auth : null);
  const [rewind, setRewind] = useState(0);
  const [inviting, setInviting] = useState(false);
  const [goingBack, setGoingBack] = useState(false);
  const leaving = useSecondTap();
  const banner = usePhaseBanner(view?.phase, { ms: 3200, quiet: 'DAY' });
  const bannerText = banner && phaseBannerText(banner, lang);
  const tell = useSend(act, lang, (action, message) => reportError(`${action}: ${message}`));
  const send: Send = (event, payload) => {
    toast.dismissKey('host');
    return tell(event, payload);
  };
  useBackGuard(`/host/${code}`);
  usePlayAlong(view);
  useScrollToTop(view?.phase, view?.round, Boolean(view?.pendingHunterShot));
  useLastSeconds(view?.day, view?.phase);
  useLeavers(view, lang);
  useScreenAwake(view !== null);
  useGameSounds(
    useMemo(() => momentOf(view), [view]),
    { late }
  );

  useEffect(() => {
    if (online) toast.dismissKey('host');
  }, [online]);
  useEffect(() => {
    if (departure?.reason === 'closed') reportError(pick(lang, 'This room has closed.', 'ห้องนี้ปิดแล้ว'));
    if (departure?.reason === 'refused') {
      reportError(departure.message ?? pick(lang, 'Moderator session rejected.', 'เซสชันผู้ดำเนินเกมไม่ถูกต้อง'));
    }
  }, [departure, lang]);

  const leave = async () => {
    if (!leaving.press(true)) return;
    // The room may already be gone.
    await act('room.leave').catch(() => undefined);
    navigate('/host');
  };

  const toasts = <ToastViewport closeLabel={pick(lang, 'Dismiss notification', 'ปิดการแจ้งเตือน')} />;
  if (!view) {
    return (
      <main className="host-main">
        <WaitingRoomBar code={code} lang={lang} />
        <section className="panel" role="status" aria-live="polite">
          <ConnectingCard lang={lang} cards={2} />
        </section>
        {toasts}
      </main>
    );
  }

  const { phase } = view;
  return (
    <main className="host-main" {...whileChanging(changing)}>
      <PhaseCurtain phase={phase} lang={lang} changing={changing} late={late} />
      {rewind > 0 && <span className="rewind-wash" key={rewind} aria-hidden="true" />}
      <RoomBar
        view={view}
        lang={lang}
        askingToLeave={Boolean(leaving.armed)}
        onInvite={() => setInviting(true)}
        onBack={phase === 'LOBBY' ? undefined : () => setGoingBack(true)}
        onUndo={
          view.canUndo && phase !== 'LOBBY'
            ? () => {
                setRewind((count) => count + 1);
                void send('moderator.override', { action: 'undo' });
              }
            : undefined
        }
        onLeave={() => void leave()}
      />
      {bannerText && (
        <div className="phase-banner host-phase-banner" key={banner} role="status" aria-live="polite">
          <MoonMark size={22} />
          <span>{bannerText}</span>
        </div>
      )}
      <InviteDialog open={inviting} code={view.roomCode} phase={phase} lang={lang} onClose={() => setInviting(false)} />
      <BackDialog
        open={goingBack && phase !== 'LOBBY'}
        phase={phase}
        lang={lang}
        onLobby={() => void send('game.toLobby')}
        onClose={() => setGoingBack(false)}
      />
      <VoicePanel auth={auth} view={view} lang={lang} send={send} />
      <AwayNotice view={view} lang={lang} />
      {phase === 'LOBBY' ? (
        <LobbyPanel view={view} lang={lang} send={send} onInvite={() => setInviting(true)} />
      ) : phase === 'ENDED' ? (
        <>
          <EndPanel view={view} lang={lang} send={send} auth={auth} />
          <EventLog id="end-log" view={view} lang={lang} send={send} />
        </>
      ) : (
        <ConsolePanel view={view} lang={lang} send={send} />
      )}
      {toasts}
    </main>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { leaveSeat, saveAvatar, type Language, type PlayerView } from '../api';
import { DeathReveal, useAnnouncements } from '../components/DeathReveal';
import { ChatButton, ChatPanel, quickReplies } from '../components/Chat';
import { HunterAim } from '../components/HunterAim';
import { PlayerName } from '../components/PlayerName';
import { LetterCard } from '../components/LetterCard';
import { PhaseCurtain } from '../components/motion';
import { SoundToggle } from '../components/SoundToggle';
import { toast, ToastViewport } from '../components/Toast';
import { BrandMark, Icon, LangToggle } from '../components/ui';
import { useLatest } from '../hooks';
import { phaseBannerText, phaseWord, pick } from '../i18n';
import { roleKeysByName, useRoleArt } from '../preload';
import { ConnectingCard, ConnectionNotice, GameStopped, GoneScreen } from '../room/RoomStatus';
import { useBackGuard, usePhaseBanner, useRoom, useScrollToTop, useStoppedGame, whileChanging } from '../room/useRoom';
import { useLeavers } from '../room/useLeavers';
import { useScreenAwake } from '../room/useScreenAwake';
import { AwayNotice } from '../components/AwayNotice';
import { useSend, type Send } from '../room/useSend';
import { momentOf, useGameSounds, useLastSeconds } from '../sound';
import { storage } from '../storage';
import { useVoice } from '../voice/useVoice';
import { VoiceDock } from '../voice/VoiceDock';
import { DawnPanel } from './DawnPanel';
import { DayPanel } from './DayPanel';
import { EliminationBeat, useEliminationBeat } from './EliminationBeat';
import { HunterPanel } from './HunterPanel';
import { LeaveDialog } from './LeaveDialog';
import { Lobby } from './Lobby';
import { NightPanel } from './night/NightPanel';
import { useNudge } from './nudge';
import { OutPanel } from './OutPanel';
import { Results } from './Results';
import { RoleSheet, type RoleSheetTab } from './RoleSheet';
import { VillageRoster } from './VillageRoster';

/** The picture chosen on this device follows its owner into every room. */
function useSavedPicture(view: PlayerView | null, save: (picture: string) => Promise<unknown>): void {
  const tries = useRef(0);
  const missing = Boolean(view && !view.players.find((player) => player.id === view.you.id)?.avatar);
  const latestSave = useLatest(save);
  useEffect(() => {
    const picture = missing && tries.current < 3 ? storage.getPicture() : null;
    if (!picture) return;
    tries.current += 1;
    latestSave.current(picture).catch(() => undefined);
  }, [missing, latestSave]);
}

/** The role card opens by itself when it is dealt, and makes way when something happens. */
function useRoleSheet(view: PlayerView | null) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<RoleSheetTab>('card');
  // The moderator may start the first night before this player has seen their card.
  const unseen = useLatest(view?.round === 1 && !view.you.ready);
  const phase = view?.phase;
  useEffect(() => {
    if (!phase || phase === 'LOBBY' || phase === 'DAWN_REVIEW') return;
    if (phase === 'NIGHT' && unseen.current) return;
    if (phase === 'DEALING') setTab('card');
    setOpen(phase === 'DEALING');
  }, [phase, unseen]);
  const show = useCallback((next: RoleSheetTab) => {
    setTab(next);
    setOpen(true);
  }, []);
  return { open, tab, show, close: () => setOpen(false) };
}

/** One player's screen, from the lobby to the results. */
export function PlayerRoom({
  code,
  token,
  lang,
  setLang,
  onLeave,
  onLost
}: {
  code: string;
  token: string;
  lang: Language;
  setLang: (lang: Language) => void;
  onLeave: () => void;
  /** The seat was given up, as this phone was not heard from for too long. */
  onLost: () => void;
}) {
  const navigate = useNavigate();
  const auth = useMemo(() => ({ code, playerToken: token }), [code, token]);
  const { view, late, changing, online, hostAway, departure, act } = useRoom<PlayerView>(auth);
  const yourName = view?.you.name;
  const death = useAnnouncements(view);
  const { beat, dismiss: dismissBeat } = useEliminationBeat(view);
  const busy = Boolean(death.current || beat);
  const roleSheet = useRoleSheet(view);
  const [leaving, setLeaving] = useState(false);
  const voice = useVoice(auth, view?.voice);
  const banner = usePhaseBanner(view?.phase, { ms: 2600, quiet: 'DAWN_REVIEW' });
  const bannerText = banner && phaseBannerText(banner, lang);
  const stopped = useStoppedGame(view?.phase);
  const send = useSend(act, lang, (title, description) =>
    toast.add({ key: 'player', variant: 'error', title, description, duration: 6000 })
  );
  useBackGuard(`/join/${code}`);
  useScrollToTop(view?.phase, view?.round, Boolean(view?.pendingHunterShot));
  useEffect(() => {
    if (yourName) storage.rememberName(yourName, code);
  }, [yourName, code]);
  useRoleArt([...(view?.you.roleKey ? [view.you.roleKey] : []), ...roleKeysByName(view?.gameRoles)]);
  useGameSounds(
    useMemo(() => momentOf(view), [view]),
    { hold: busy, late }
  );
  useLastSeconds(view?.day, view?.phase);
  useNudge(view, lang);
  useLeavers(view, lang);
  useScreenAwake(view !== null && !departure);
  useSavedPicture(view, (picture) => saveAvatar(auth, picture));

  useEffect(() => {
    if (online) toast.dismissKey('player');
  }, [online]);
  useEffect(() => {
    if (departure?.reason !== 'refused') return;
    toast.add({
      key: 'player',
      variant: 'error',
      title: pick(lang, 'Reconnect', 'เชื่อมต่อใหม่'),
      description: departure.message ?? pick(lang, 'Could not reconnect to the room.', 'ไม่สามารถเชื่อมต่อห้องอีกครั้งได้'),
      duration: 0,
      action: { label: pick(lang, 'Join again', 'เข้าร่วมใหม่'), onClick: onLeave }
    });
  }, [departure, lang, onLeave]);

  const isLost = departure?.reason === 'lost';
  useEffect(() => {
    if (isLost) onLost();
    // Once is enough, whatever else changes meanwhile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLost]);

  const away = { lang, setLang, code, onLeave };
  if (departure?.reason === 'closed') {
    return (
      <GoneScreen {...away} icon="leave" title={pick(lang, 'The moderator has left the room', 'ผู้ดำเนินเกมออกจากห้องแล้ว')} action={pick(lang, 'Join a new room', 'เข้าร่วมห้องใหม่')}>
        {pick(
          lang,
          'This room is closed now. Please join a new room with the new code from your moderator.',
          'ห้องนี้ปิดแล้ว กรุณาเข้าร่วมห้องใหม่ด้วยรหัสใหม่จากผู้ดำเนินเกม'
        )}
      </GoneScreen>
    );
  }
  // With an account the same answer comes when the seat was opened somewhere else.
  if (departure?.reason === 'kicked' && storage.getAccountToken()) {
    return (
      <GoneScreen {...away} icon="users" title={pick(lang, 'You are no longer in this seat', 'คุณไม่ได้อยู่ที่นั่งนี้แล้ว')} action={pick(lang, 'Join again', 'เข้าร่วมอีกครั้ง')}>
        {pick(
          lang,
          'Your seat was opened on another phone, or the moderator removed you. Join again to play on this one.',
          'ที่นั่งของคุณถูกเปิดในมือถืออีกเครื่อง หรือผู้ดำเนินเกมนำคุณออก เข้าร่วมอีกครั้งเพื่อเล่นในเครื่องนี้'
        )}
      </GoneScreen>
    );
  }
  if (departure?.reason === 'kicked') {
    return (
      <GoneScreen {...away} icon="kick" isBad title={pick(lang, 'You were removed from the room', 'คุณถูกนำออกจากห้องแล้ว')} action={pick(lang, 'Join another room', 'เข้าร่วมห้องอื่น')}>
        {pick(
          lang,
          'The moderator kicked you from this game. You can ask them to let you join again, or join another room with a fresh code.',
          'ผู้ดำเนินเกมเตะคุณออกจากเกมนี้ คุณสามารถขอเข้าร่วมอีกครั้ง หรือเข้าร่วมห้องอื่นด้วยรหัสใหม่'
        )}
      </GoneScreen>
    );
  }

  return (
    <div className="pl-shell" {...whileChanging(changing)}>
      {view && <PhaseCurtain phase={view.phase} lang={lang} changing={changing} covered={busy} late={late} />}
      {beat && view && <EliminationBeat you={view.you} lang={lang} night={beat.night} onDismiss={dismissBeat} />}
      <DeathReveal death={death.current} lang={lang} youId={view?.you.id} onClose={death.dismiss} />
      <header className="pl-header pl-header-room">
        <BrandMark />
        <span className="room-chip">
          <span className="room-chip-label">{pick(lang, 'Room', 'ห้อง')}</span> {code}
        </span>
        <div className="pl-header-right">
          {view?.settings.auto && storage.getModeratorToken() && (
            <button
              type="button"
              className="btn btn-sm btn-ghost btn-icon"
              aria-label={pick(lang, 'Moderator console', 'คอนโซลผู้ดำเนินเกม')}
              title={pick(lang, 'Moderator console', 'คอนโซลผู้ดำเนินเกม')}
              onClick={() => navigate(`/host/${code}`)}
            >
              <Icon name="sliders" size={18} />
            </button>
          )}
          <SoundToggle lang={lang} />
          <LangToggle lang={lang} onChange={setLang} />
          <button
            type="button"
            className="btn btn-sm btn-ghost btn-icon"
            aria-haspopup="dialog"
            aria-label={pick(lang, 'Leave the room', 'ออกจากห้อง')}
            title={pick(lang, 'Leave the room', 'ออกจากห้อง')}
            onClick={() => setLeaving(true)}
          >
            <Icon name="leave" size={18} />
          </button>
        </div>
      </header>
      <LeaveDialog
        open={leaving}
        code={code}
        stage={view?.phase === 'LOBBY' ? 'lobby' : view?.you.alive && view.phase !== 'ENDED' ? 'alive' : 'done'}
        lang={lang}
        onStay={() => setLeaving(false)}
        onLeave={() => {
          onLeave();
          leaveSeat(auth);
        }}
      />
      {bannerText && (
        <div className="phase-banner" key={banner} role="status" aria-live="polite">
          {bannerText}
        </div>
      )}
      <ConnectionNotice online={online} hostAway={hostAway} lang={lang} />
      {view && <AwayNotice view={view} youId={view.you.id} lang={lang} />}
      <VoiceDock
        voice={voice}
        rules={view?.voice}
        lang={lang}
        hostName={pick(lang, 'Moderator', 'ผู้ดำเนินเกม')}
        // Only while cards are dealt is there no list of players on screen.
        listed={view && view.phase !== 'DEALING' ? view.players : []}
      />
      {!view ? (
        <div className="pl-card" role="status" aria-live="polite">
          <ConnectingCard lang={lang} />
        </div>
      ) : view.game ? (
        <Results view={view} lang={lang} hold={Boolean(death.current)} auth={auth}>
          <ChatPanel id="end-chat" chat={view.chat} lang={lang} youId={view.you.id} send={send} quick={quickReplies('ended', 'player', lang)} />
        </Results>
      ) : view.phase === 'LOBBY' ? (
        <>
          {stopped && <GameStopped lang={lang} seated />}
          <Lobby view={view} lang={lang} auth={auth} send={send} />
        </>
      ) : (
        <>
          <StatusBar view={view} lang={lang} onOpenRole={roleSheet.show} />
          <RoleSheet
            view={view}
            lang={lang}
            send={send}
            open={roleSheet.open}
            initialTab={roleSheet.tab}
            onClose={roleSheet.close}
          />
          <GamePanels view={view} lang={lang} send={send} onOpenRole={() => roleSheet.show('card')} />
          <ChatButton chat={view.chat} lang={lang} youId={view.you.id} send={send} />
        </>
      )}
      <ToastViewport closeLabel={pick(lang, 'Dismiss notification', 'ปิดการแจ้งเตือน')} />
    </div>
  );
}

/** Which part of the game it is, and the way to the role card and the guide. */
function StatusBar({ view, lang, onOpenRole }: { view: PlayerView; lang: Language; onOpenRole: (tab: RoleSheetTab) => void }) {
  return (
    <div className="pl-statusbar">
      <div className="pl-status-text">
        <span className="pl-status-phase">
          {phaseWord(view.phase, lang)}
          {view.round ? ` ${view.round}` : ''}
        </span>
        <span className="pl-status-sub">
          <PlayerName {...view.you} />{' '}
          <span className="whole-word">
            · {pick(lang, 'Seat', 'ที่นั่ง')} {view.you.seatNo}
          </span>
        </span>
      </div>
      <div className="pl-status-actions">
        <button
          type="button"
          className="pl-role-button"
          onClick={() => onOpenRole('card')}
        >
          <Icon name="eye" size={16} />
          <span>{pick(lang, 'Your role', 'บทบาทของคุณ')}</span>
        </button>
        <button
          type="button"
          className="pl-guide-button"
          aria-label={pick(lang, 'How to play', 'วิธีเล่น')}
          title={pick(lang, 'How to play', 'วิธีเล่น')}
          onClick={() => onOpenRole('guide')}
        >
          <Icon name="help" size={20} />
        </button>
      </div>
    </div>
  );
}

/** What this player can do or follow right now. */
function GamePanels({ view, lang, send, onOpenRole }: { view: PlayerView; lang: Language; send: Send; onOpenRole: () => void }) {
  const { phase, round, you, players, pendingHunterShot } = view;
  const roster = <VillageRoster players={players} phase={phase} dawn={view.dawn} youId={you.id} lang={lang} />;
  return (
    <>
      {pendingHunterShot?.canShoot && (
        <HunterPanel players={players} targets={pendingHunterShot.legalTargets} deadline={pendingHunterShot.deadline} lang={lang} send={send} />
      )}
      {pendingHunterShot && !pendingHunterShot.canShoot && <HunterAim shot={pendingHunterShot} lang={lang} />}
      <LetterCard letter={view.letter} lang={lang} />
      {!you.alive && !view.nightPrompt && (
        <>
          <OutPanel view={view} lang={lang} />
          {roster}
        </>
      )}
      {phase === 'DEALING' && <DealingPanel ready={you.ready} lang={lang} onOpenRole={onOpenRole} />}
      {phase === 'NIGHT' && <NightPanel key={`night-${round}`} view={view} lang={lang} send={send} />}
      {phase === 'DAWN_REVIEW' && <DawnPanel key={`dawn-${round}`} view={view} lang={lang} />}
      {(phase === 'DAY' || phase === 'VOTING') && !pendingHunterShot && (
        <DayPanel key={`day-${phase}-${round}`} view={view} lang={lang} send={send} />
      )}
      {you.alive && ['DAWN_REVIEW', 'DAY', 'VOTING'].includes(phase) && roster}
    </>
  );
}

function DealingPanel({ ready, lang, onOpenRole }: { ready: boolean; lang: Language; onOpenRole: () => void }) {
  return (
    <section className="pl-card pl-night-wait" aria-live="polite">
      <h2 className="pl-title">
        {ready
          ? pick(lang, 'You are ready', 'คุณพร้อมแล้ว')
          : pick(lang, 'Look at your role card', 'ดูการ์ดบทบาทของคุณ')}
      </h2>
      <p className="pl-script">
        {ready
          ? pick(
              lang,
              'The night starts when everyone has seen their role.',
              'กลางคืนจะเริ่มเมื่อทุกคนดูบทบาทของตนแล้ว'
            )
          : pick(
              lang,
              'Open your card and tap it to see your role. The game waits for you.',
              'เปิดการ์ดแล้วแตะเพื่อดูบทบาท เกมกำลังรอคุณอยู่'
            )}
      </p>
      {!ready && (
        <button
          type="button"
          className="btn btn-primary btn-lg btn-block"
          onClick={onOpenRole}
        >
          <Icon name="eye" size={18} />
          {pick(lang, 'Open my role card', 'เปิดการ์ดบทบาท')}
        </button>
      )}
    </section>
  );
}

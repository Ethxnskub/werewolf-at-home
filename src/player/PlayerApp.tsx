import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { createRoomSocket, emitAck, errorText, normalizeCode, saveAvatar, storage, type Language, type PlayerView, type RoomSocket } from '../api';
import { actionLabel, phaseBannerText, phaseWord, pick } from '../i18n';
import { BrandMark, Icon, LangToggle } from '../components/ui';
import { NotFoundPage } from '../components/StatusPage';
import { PhaseCurtain, prefersReducedMotion } from '../components/motion';
import { toast, ToastViewport } from '../components/Toast';
import { DeathReveal, useAnnouncements } from '../components/DeathReveal';
import { VoiceDock } from '../voice/VoiceDock';
import { useVoice } from '../voice/useVoice';

import { roleKeysByName, useRoleArt } from '../preload';
import { momentOf, useGameSounds } from '../sound';
import { SoundToggle } from '../components/SoundToggle';
import { GhostChat } from '../components/GhostChat';
import { JoinScreen } from './JoinScreen';
import { RoleSheet } from './RoleSheet';
import { Lobby } from './Lobby';
import { LeaveDialog } from './LeaveDialog';
import { VillageRoster } from './VillageRoster';
import { NightPanel, HunterPanel, OutPanel } from './NightPanel';
import { DawnPanel } from './DawnPanel';
import { DayPanel } from './DayPanel';
import { Results } from './Results';

export default function PlayerApp() {
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const query = new URLSearchParams(location.search);
  const pathCode = (params.code ?? '').trim();
  const queryCode = (query.get('code') ?? '').trim();
  const initialCode = normalizeCode(pathCode || queryCode);
  const [lang, setLangState] = useState<Language>(() => storage.getLang());
  const [gate, setGate] = useState<'idle' | 'missing'>('idle');
  const [missingCode, setMissingCode] = useState('');
  const [session, setSession] = useState<{ code: string; token: string; playerId: string } | null>(() => {
    if (initialCode) {
      const saved = storage.getPlayerSession(initialCode);
      if (saved) return { code: initialCode, ...saved };
    }
    return null;
  });

  const setLang = (next: Language) => {
    storage.setLang(next);
    setLangState(next);
  };

  const sessionCode = session?.code;
  useEffect(() => {
    if (!sessionCode) return;
    const target = `/join/${sessionCode}`;
    if (location.pathname !== target) navigate(target, { replace: true });
  }, [sessionCode, location.pathname, navigate]);

  const goHome = () => {
    setGate('idle');
    setMissingCode('');
    navigate('/join', { replace: true });
  };

  if (!session && gate === 'missing') {
    return <NotFoundPage code={missingCode} lang={lang} setLang={setLang} onHome={goHome} />;
  }

  if (session) {
    return (
      <PlayerRoom
        key={session.code + session.token}
        code={session.code}
        token={session.token}
        lang={lang}
        setLang={setLang}
        onLeave={() => {
          storage.clearPlayerSession(session.code);
          setSession(null);
          navigate('/join', { replace: true });
        }}
      />
    );
  }
  return (
    <JoinScreen
      lang={lang}
      setLang={setLang}
      initialCode={initialCode}
      onJoined={setSession}
      onRoomMissing={(code) => {
        setMissingCode(code.slice(0, 12));
        setGate('missing');
      }}
    />
  );
}

function PlayerRoom({
  code,
  token,
  lang,
  setLang,
  onLeave
}: {
  code: string;
  token: string;
  lang: Language;
  setLang: (lang: Language) => void;
  onLeave: () => void;
}) {
  const [view, setView] = useState<PlayerView | null>(null);
  const [online, setOnline] = useState(false);
  const [hostAway, setHostAway] = useState(false);
  const death = useAnnouncements(view);
  useRoleArt([...(view?.you.roleKey ? [view.you.roleKey] : []), ...roleKeysByName(view?.gameRoles)]);
  const voice = useVoice({ code, playerToken: token }, view?.voice);
  // The picture chosen on this device follows its owner into every room.
  const pictureTries = useRef(0);
  const needsPicture = Boolean(view && !view.players.find((player) => player.id === view.you.id)?.avatar);
  useEffect(() => {
    const picture = needsPicture && pictureTries.current < 3 ? storage.getPicture() : null;
    if (!picture) return;
    pictureTries.current += 1;
    saveAvatar({ code, playerToken: token }, picture).catch(() => undefined);
  }, [needsPicture, code, token]);
  const [kicked, setKicked] = useState(false);
  const [roomClosed, setRoomClosed] = useState(false);
  const [phaseBanner, setPhaseBanner] = useState('');
  const [roleOpen, setRoleOpen] = useState(false);
  const [roleTab, setRoleTab] = useState<'card' | 'guide'>('card');
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [beat, setBeat] = useState<{ phase: PlayerView['phase']; key: number } | null>(null);
  useGameSounds(
    useMemo(() => momentOf(view), [view]),
    Boolean(death.current || beat)
  );
  const prevPhase = useRef<PlayerView['phase'] | null>(null);
  const aliveRef = useRef<boolean | null>(null);
  const beatTimerRef = useRef<number | null>(null);

  // The host may start the first night before this player has seen their card.
  const cardUnseenRef = useRef(false);
  useEffect(() => {
    cardUnseenRef.current = view?.round === 1 && !view.you.ready;
  }, [view]);

  useEffect(() => {
    const phase = view?.phase;
    if (!phase) return;
    if (phase === 'NIGHT' && cardUnseenRef.current) return;
    if (phase === 'DEALING') {
      setRoleTab('card');
      setRoleOpen(true);
    } else if (phase === 'NIGHT' || phase === 'DAY' || phase === 'VOTING' || phase === 'ENDED') setRoleOpen(false);
  }, [view?.phase]);

  const viewPhase = view?.phase;
  const viewRound = view?.round;
  useEffect(() => {
    if (viewPhase === undefined || viewRound === undefined) return;
    window.scrollTo(0, 0);
  }, [viewPhase, viewRound]);

  useEffect(() => {
    const alive = view?.you.alive ?? null;
    const was = aliveRef.current;
    aliveRef.current = alive;
    if (!view || alive !== false || was !== true || view.phase === 'ENDED') return;
    // An announcement already tells this player.
    const announced = [...view.dayDeaths, ...(view.voteOut ? [view.voteOut] : [])];
    if (announced.some((entry) => entry.player.id === view.you.id)) return;
    if (prefersReducedMotion()) return;
    const key = Date.now();
    setBeat({ phase: view.phase, key });
    if (beatTimerRef.current) window.clearTimeout(beatTimerRef.current);
    beatTimerRef.current = window.setTimeout(() => setBeat(null), 2300);
  }, [view]);

  useEffect(
    () => () => {
      if (beatTimerRef.current) window.clearTimeout(beatTimerRef.current);
    },
    []
  );
  const socketRef = useRef<RoomSocket | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (action: string, message: string, withRejoin = false) => {
      toast.add({
        key: 'player',
        variant: 'error',
        title: action,
        description: message,
        duration: withRejoin ? 0 : 6000,
        action: withRejoin
          ? { label: pick(lang, 'Join again', 'เข้าร่วมใหม่'), onClick: onLeave }
          : undefined
      });
    },
    [lang, onLeave]
  );

  useEffect(() => {
    const url = `/join/${code}`;
    if (window.location.pathname !== url) window.history.replaceState({ roomGuard: true }, '', url);
    window.history.pushState({ roomGuard: true }, '', url);
    const onPop = () => window.history.pushState({ roomGuard: true }, '', url);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [code]);

  useEffect(() => {
    const socket = createRoomSocket({ code, playerToken: token });
    socketRef.current = socket;
    socket.on('connect', () => {
      setOnline(true);
      toast.dismissKey('player');
    });
    socket.on('disconnect', () => setOnline(false));
    socket.on('moderator.presence', (payload: { away: boolean }) => setHostAway(payload.away));
    socket.on('state.sync', (payload: { view?: PlayerView }) => {
      if (!payload?.view) return;
      const nextPhase = payload.view.phase;
      if (prevPhase.current && prevPhase.current !== nextPhase) {
        setPhaseBanner(nextPhase === 'DAWN_REVIEW' ? '' : phaseBannerText(nextPhase, lang));
        if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
        bannerTimerRef.current = window.setTimeout(() => setPhaseBanner(''), 2600);
      }
      prevPhase.current = nextPhase;
      setView(payload.view);
    });
    socket.on('auth.error', (payload: { error?: string }) => {
      showToast(
        pick(lang, 'Reconnect', 'เชื่อมต่อใหม่'),
        payload?.error ?? pick(lang, 'Could not reconnect to the room.', 'ไม่สามารถเชื่อมต่อห้องอีกครั้งได้'),
        true
      );
    });
    socket.on('player.kicked', () => {
      setKicked(true);
      setOnline(false);
      socket.disconnect();
    });
    socket.on('room.closed', () => {
      setRoomClosed(true);
      setOnline(false);
      socket.disconnect();
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, [code, token, lang, showToast]);

  const send = async (event: string, payload: unknown = {}): Promise<boolean> => {
    try {
      const res = await emitAck(socketRef.current, event, payload);
      if (!res.ok) {
        showToast(actionLabel(event, lang), res.error ?? pick(lang, 'Action rejected.', 'คำสั่งถูกปฏิเสธ'));
        return false;
      }
      return true;
    } catch (err) {
      showToast(actionLabel(event, lang), errorText(err, pick(lang, 'Connection problem.', 'การเชื่อมต่อมีปัญหา')));
      return false;
    }
  };

  if (roomClosed) {
    return (
      <div className="kicked-screen">
        <div className="kicked-card" role="alert">
          <BrandMark />
          <p className="eyebrow">
            {pick(lang, 'Room', 'ห้อง')} <span className="tabular">{code}</span>
          </p>
          <span className="kicked-icon" aria-hidden="true">
            <Icon name="leave" size={22} />
          </span>
          <h1>{pick(lang, 'The moderator has left the room', 'ผู้ดำเนินเกมออกจากห้องแล้ว')}</h1>
          <p className="muted">
            {pick(
              lang,
              'This room is closed now. Please join a new room with the new code from your moderator.',
              'ห้องนี้ปิดแล้ว กรุณาเข้าร่วมห้องใหม่ด้วยรหัสใหม่จากผู้ดำเนินเกม'
            )}
          </p>
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={onLeave}>
            {pick(lang, 'Join a new room', 'เข้าร่วมห้องใหม่')}
            <Icon name="arrow-right" size={18} className="arrow" />
          </button>
          <div className="kicked-foot">
            <LangToggle lang={lang} onChange={setLang} />
          </div>
        </div>
      </div>
    );
  }

  if (kicked) {
    return (
      <div className="kicked-screen">
        <div className="kicked-card" role="alert">
          <BrandMark />
          <p className="eyebrow">
            {pick(lang, 'Room', 'ห้อง')} <span className="tabular">{code}</span>
          </p>
          <span className="kicked-icon" aria-hidden="true">
            <Icon name="kick" size={22} />
          </span>
          <h1>{pick(lang, 'You were removed from the room', 'คุณถูกนำออกจากห้องแล้ว')}</h1>
          <p className="muted">
            {pick(
              lang,
              'The moderator kicked you from this game. You can ask them to let you join again, or join another room with a fresh code.',
              'ผู้ดำเนินเกมเตะคุณออกจากเกมนี้ คุณสามารถขอเข้าร่วมอีกครั้ง หรือเข้าร่วมห้องอื่นด้วยรหัสใหม่'
            )}
          </p>
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={onLeave}>
            {pick(lang, 'Join another room', 'เข้าร่วมห้องอื่น')}
            <Icon name="arrow-right" size={18} className="arrow" />
          </button>
          <div className="kicked-foot">
            <LangToggle lang={lang} onChange={setLang} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pl-shell">
      {view && <PhaseCurtain phase={view.phase} lang={lang} hold={Boolean(death.current || beat)} />}
      {beat && view && (
        <EliminationBeat
          view={view}
          lang={lang}
          night={beat.phase === 'NIGHT' || beat.phase === 'DEALING' || beat.phase === 'DAWN_REVIEW'}
          onDismiss={() => setBeat(null)}
        />
      )}
      <DeathReveal death={death.current} lang={lang} youId={view?.you.id} onClose={death.dismiss} />
      <header className="pl-header pl-header-room">
        <BrandMark />
        <span className="room-chip">
          <span className="room-chip-label">{pick(lang, 'Room', 'ห้อง')}</span> {code}
        </span>
        <div className="pl-header-right">
          <SoundToggle lang={lang} />
          <LangToggle lang={lang} onChange={setLang} />
          <button
            type="button"
            className="btn btn-sm btn-ghost btn-icon"
            aria-haspopup="dialog"
            aria-label={pick(lang, 'Leave the room', 'ออกจากห้อง')}
            title={pick(lang, 'Leave the room', 'ออกจากห้อง')}
            onClick={() => setLeaveOpen(true)}
          >
            <Icon name="leave" size={18} />
          </button>
        </div>
      </header>
      <LeaveDialog
        open={leaveOpen}
        code={code}
        lang={lang}
        onStay={() => setLeaveOpen(false)}
        onLeave={onLeave}
      />
      {phaseBanner && (
        <div className="phase-banner" key={phaseBanner} role="status" aria-live="polite">
          {phaseBanner}
        </div>
      )}
      {!online && (
        <div className="pl-banner warn" role="status">
          {pick(lang, 'Connection lost. Reconnecting…', 'การเชื่อมต่อขาดหาย กำลังเชื่อมต่อใหม่…')}
        </div>
      )}
      {online && hostAway && (
        <div className="pl-banner" role="status">
          {pick(
            lang,
            'The host is away. The room stays open until they return.',
            'ผู้ดำเนินเกมไม่อยู่ชั่วคราว ห้องยังเปิดอยู่จนกว่าจะกลับมา'
          )}
        </div>
      )}
      <VoiceDock
        voice={voice}
        rules={view?.voice}
        lang={lang}
        hostName={pick(lang, 'Moderator', 'ผู้ดำเนินเกม')}
        // Only these two phases have no list of players on screen.
        listed={view && view.phase !== 'DEALING' && view.phase !== 'ENDED' ? view.players : []}
      />
      {!view ? (
        <div className="pl-card" role="status" aria-live="polite">
          <div className="skeleton">
            <div className="sk-line sk-title" />
            <div className="sk-line" />
            <div className="sk-line sk-short" />
            <div className="sk-card" />
          </div>
          <p className="muted small" style={{ marginTop: '16px' }}>
            {pick(lang, 'Connecting to the room…', 'กำลังเชื่อมต่อห้อง…')}
          </p>
        </div>
      ) : view.game ? (
        <Results view={view} lang={lang} hold={Boolean(death.current)} auth={{ code, playerToken: token }}>
          <GhostChat chat={view.ghostChat} lang={lang} youId={view.you.id} send={send} />
        </Results>
      ) : (
        <>
          {view.phase !== 'LOBBY' && (
            <div className="pl-statusbar">
              <div className="pl-status-text">
                <span className="pl-status-phase">
                  {phaseWord(view.phase, lang)}
                  {view.round ? ` ${view.round}` : ''}
                </span>
                <span className="pl-status-sub">
                  {view.you.name} · {pick(lang, 'Seat', 'ที่นั่ง')} {view.you.seatNo}
                </span>
              </div>
              <div className="pl-status-actions">
                <button
                  type="button"
                  className="pl-role-button"
                  onClick={() => {
                    setRoleTab('card');
                    setRoleOpen(true);
                  }}
                >
                  <Icon name="eye" size={16} />
                  <span>{pick(lang, 'Your role', 'บทบาทของคุณ')}</span>
                </button>
                <button
                  type="button"
                  className="pl-guide-button"
                  aria-label={pick(lang, 'How to play', 'วิธีเล่น')}
                  title={pick(lang, 'How to play', 'วิธีเล่น')}
                  onClick={() => {
                    setRoleTab('guide');
                    setRoleOpen(true);
                  }}
                >
                  <Icon name="help" size={20} />
                </button>
              </div>
            </div>
          )}
          {view.phase !== 'LOBBY' && (
            <RoleSheet
              view={view}
              lang={lang}
              send={send}
              open={roleOpen}
              initialTab={roleTab}
              onClose={() => setRoleOpen(false)}
            />
          )}
          {view.phase === 'LOBBY' ? (
            <Lobby view={view} lang={lang} auth={{ code, playerToken: token }} />
          ) : (
            <>
              {view.pendingHunterShot?.canShoot && (
                <HunterPanel
                  targets={view.pendingHunterShot.legalTargets.map((target) => ({
                    ...target,
                    avatar: view.players.find((player) => player.id === target.id)?.avatar
                  }))}
                  lang={lang} send={send} />
              )}
              {!view.you.alive && !view.nightPrompt && (
                <>
                  <OutPanel view={view} lang={lang} />
                  <VillageRoster players={view.players} phase={view.phase} dawn={view.dawn} youId={view.you.id} lang={lang} />
                </>
              )}
              <GhostChat chat={view.ghostChat} lang={lang} youId={view.you.id} send={send} />
              {view.phase === 'DEALING' && (
                <section className="pl-card pl-night-wait" aria-live="polite">
                  <h2 className="pl-title">
                    {view.you.ready
                      ? pick(lang, 'You are ready', 'คุณพร้อมแล้ว')
                      : pick(lang, 'Look at your role card', 'ดูการ์ดบทบาทของคุณ')}
                  </h2>
                  <p className="pl-script">
                    {view.you.ready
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
                  {!view.you.ready && (
                    <button
                      type="button"
                      className="btn btn-primary btn-lg btn-block"
                      onClick={() => {
                        setRoleTab('card');
                        setRoleOpen(true);
                      }}
                    >
                      <Icon name="eye" size={18} />
                      {pick(lang, 'Open my role card', 'เปิดการ์ดบทบาท')}
                    </button>
                  )}
                </section>
              )}
              {view.phase === 'NIGHT' && (
                <NightPanel key={`night-${view.phase}-${view.round}`} view={view} lang={lang} send={send} />
              )}
              {view.phase === 'DAWN_REVIEW' && <DawnPanel key={`dawn-${view.round}`} view={view} lang={lang} />}
              {(view.phase === 'DAY' || view.phase === 'VOTING') && (
                <DayPanel key={`day-${view.phase}-${view.round}`} view={view} lang={lang} send={send} />
              )}
              {view.you.alive && ['DAWN_REVIEW', 'DAY', 'VOTING'].includes(view.phase) && (
                <VillageRoster players={view.players} phase={view.phase} dawn={view.dawn} youId={view.you.id} lang={lang} />
              )}
            </>
          )}
        </>
      )}
      <ToastViewport closeLabel={pick(lang, 'Dismiss notification', 'ปิดการแจ้งเตือน')} />
    </div>
  );
}

function EliminationBeat({
  view,
  lang,
  night,
  onDismiss
}: {
  view: PlayerView;
  lang: Language;
  night: boolean;
  onDismiss: () => void;
}) {
  const you = view.you;
  const roleName =
    (lang === 'th' ? you.roleNameTh ?? you.roleNameEn : you.roleNameEn ?? you.roleNameTh) ??
    pick(lang, 'Unknown role', 'ไม่ทราบบทบาท');
  const title = night
    ? pick(lang, 'Taken in the night', 'คืนนั้นพรากคุณไป')
    : pick(lang, 'Voted out by the village', 'หมู่บ้านลงมติให้คุณออก');
  const line = night
    ? pick(lang, 'The village wakes to find you gone.', 'หมู่บ้านตื่นขึ้นมาและพบว่าคุณจากไป')
    : pick(lang, 'Your seat is closed for this game.', 'ที่นั่งของคุณปิดสำหรับเกมนี้');
  return (
    <div
      className={`beat-overlay ${night ? 'beat-night' : 'beat-day'}`}
      role="status"
      aria-live="assertive"
      onClick={onDismiss}
    >
      <span className="beat-vignette" aria-hidden="true" />
      <span className="beat-embers" aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <i key={i} style={{ '--i': i } as CSSProperties} />
        ))}
      </span>
      <div className="beat-card">
        <span className="beat-seat" aria-hidden="true">
          <span className="beat-seat-no">{you.seatNo}</span>
          <span className="beat-slash" />
        </span>
        <p className="eyebrow">
          {pick(lang, `Seat ${you.seatNo} · ${you.name}`, `ที่นั่ง ${you.seatNo} · ${you.name}`)}
        </p>
        <h2 className="beat-title">{title}</h2>
        <p className="beat-role">
          {pick(lang, 'You were', 'คุณคือ')} <strong>{roleName}</strong>
        </p>
        <p className="muted small">{line}</p>
        <p className="beat-hint">{pick(lang, 'Tap to continue', 'แตะเพื่อดำเนินต่อ')}</p>
      </div>
    </div>
  );
}

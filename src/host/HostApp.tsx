import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError, createRoomSocket, emitAck, errorText, fetchModeratorSession, storage, type Language, type ModeratorView, type RoomSocket } from '../api';
import { actionLabel, phaseBannerText, pick } from '../i18n';
import { BrandMark, Icon, LangToggle, MoonMark } from '../components/ui';
import { ModeratorPasswordForm } from '../components/ModeratorAccess';
import { ForbiddenPage } from '../components/StatusPage';
import { PhaseCurtain } from '../components/motion';
import { toast, ToastViewport } from '../components/Toast';

import { useRoleArt } from '../preload';
import { momentOf, useGameSounds } from '../sound';
import { SoundToggle } from '../components/SoundToggle';
import { GhostChat } from '../components/GhostChat';
import { HostHome } from './HostHome';
import { InviteDialog } from './InviteDialog';
import { LobbyPanel } from './LobbyPanel';
import { ConsolePanel } from './ConsolePanel';
import { EndPanel } from './EndPanel';
import { EventLog } from './EventLog';
import { PhaseTrack } from './PhaseTrack';
import { VoicePanel } from './VoicePanel';

export default function HostApp() {
  const navigate = useNavigate();
  const [lang, setLangState] = useState<Language>(() => storage.getLang());
  const setLang = (next: Language) => {
    storage.setLang(next);
    setLangState(next);
  };
  const [access, setAccess] = useState<'checking' | 'denied' | 'error' | 'granted'>(() =>
    storage.getModeratorToken() ? 'checking' : 'denied'
  );
  const [checkNonce, setCheckNonce] = useState(0);
  const { code } = useParams();

  useEffect(() => {
    const token = storage.getModeratorToken();
    if (!token) {
      setAccess('denied');
      return;
    }
    let cancelled = false;
    setAccess('checking');
    fetchModeratorSession(token)
      .then(() => {
        if (!cancelled) setAccess('granted');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
          storage.lockModerator();
          setAccess('denied');
        } else {
          setAccess('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [checkNonce]);

  const lockConsole = () => {
    storage.lockModerator();
    setAccess('denied');
  };

  if (access !== 'granted' && access !== 'checking') {
    return (
      <ForbiddenPage
        lang={lang}
        setLang={setLang}
        reason="host"
        onHome={() => navigate('/')}
        action={
          <>
            <ModeratorPasswordForm lang={lang} inputId="moderator-password-host" onUnlocked={() => setAccess('granted')} />
            {access === 'error' && (
              <button type="button" className="btn btn-lg" onClick={() => setCheckNonce((n) => n + 1)}>
                {pick(lang, 'Try again', 'ลองอีกครั้ง')}
              </button>
            )}
          </>
        }
      />
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <h1 className="sr-only">{pick(lang, 'Moderator console', 'คอนโซลผู้ดำเนินเกม')}</h1>
        <BrandMark sub={pick(lang, 'Moderator console', 'คอนโซลผู้ดำเนินเกม')} />
        <div className="topbar-actions">
          <SoundToggle lang={lang} />
          <LangToggle lang={lang} onChange={setLang} />
        </div>
      </header>
      {access === 'checking' ? (
        <main className="kicked-screen status-screen">
          <section className="kicked-card status-card" aria-live="polite">
            <BrandMark />
            <p className="eyebrow status-eyebrow">{pick(lang, 'Verifying moderator access', 'กำลังตรวจสอบสิทธิ์ผู้ดำเนินเกม')}</p>
            <p className="muted">{pick(lang, 'One moment while we check your session with the server.', 'รอสักครู่ กำลังตรวจสอบเซสชันกับเซิร์ฟเวอร์')}</p>
          </section>
        </main>
      ) : code ? (
        <HostRoom code={code} lang={lang} />
      ) : (
        <HostHome lang={lang} onForbidden={lockConsole} />
      )}
    </div>
  );
}

function HostRoom({ code, lang }: { code: string; lang: Language }) {
  const navigate = useNavigate();
  const moderatorSession = storage.getModeratorToken() ?? '';
  const [view, setView] = useState<ModeratorView | null>(null);
  const [error, setError] = useState('');
  const reportError = useCallback((message: string) => {
    setError(message);
    if (message) {
      toast.error(message, { key: 'host', duration: 6000 });
    } else {
      toast.dismissKey('host');
    }
  }, []);
  const socketRef = useRef<RoomSocket | null>(null);
  useRoleArt(Object.keys(view?.roleCounts ?? {}));
  useGameSounds(useMemo(() => momentOf(view), [view]));
  const [deathIds, setDeathIds] = useState<string[]>([]);
  const serverDeathsRef = useRef('');
  const [rewind, setRewind] = useState(0);
  const [inviting, setInviting] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [phaseBanner, setPhaseBanner] = useState('');
  const prevPhaseRef = useRef<ModeratorView['phase'] | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  const showPhaseBanner = useCallback(
    (phase: ModeratorView['phase']) => {
      const text = phase === 'DAY' ? '' : phaseBannerText(phase, lang);
      if (!text) return;
      setPhaseBanner(text);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => setPhaseBanner(''), 3200);
    },
    [lang]
  );

  const viewPhase = view?.phase;
  const viewRound = view?.round;
  useEffect(() => {
    if (viewPhase === undefined || viewRound === undefined) return;
    window.scrollTo(0, 0);
  }, [viewPhase, viewRound]);

  useEffect(
    () => () => {
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    },
    []
  );

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(''), 6000);
    return () => clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    const url = `/host/${code}`;
    if (window.location.pathname !== url) window.history.replaceState({ roomGuard: true }, '', url);
    window.history.pushState({ roomGuard: true }, '', url);
    const onPop = () => window.history.pushState({ roomGuard: true }, '', url);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [code]);

  useEffect(() => {
    if (!moderatorSession) return;
    const socket = createRoomSocket({ code, moderatorSession });
    socketRef.current = socket;
    socket.on('connect', () => {
      reportError('');
    });
    socket.on('state.sync', (payload: { view?: ModeratorView }) => {
      if (payload?.view) {
        const nextPhase = payload.view.phase;
        if (prevPhaseRef.current && prevPhaseRef.current !== nextPhase) {
          showPhaseBanner(nextPhase);
        }
        prevPhaseRef.current = nextPhase;
        setView(payload.view);
        // Any sync used to reset the list, dropping deaths the moderator was still editing.
        const deaths = payload.view.night?.resolved?.deaths ?? [];
        if (deaths.join() !== serverDeathsRef.current) {
          serverDeathsRef.current = deaths.join();
          setDeathIds(deaths);
        }
      }
    });
    socket.on('auth.error', (payload: { error?: string }) => {
      reportError(payload?.error ?? pick(lang, 'Moderator session rejected.', 'เซสชันผู้ดำเนินเกมไม่ถูกต้อง'));
    });
    socket.on('room.closed', () => {
      reportError(pick(lang, 'This room has closed.', 'ห้องนี้ปิดแล้ว'));
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [code, moderatorSession, lang, showPhaseBanner, reportError]);

  const send = async (event: string, payload: unknown = {}) => {
    reportError('');
    const label = actionLabel(event, lang);
    try {
      const res = await emitAck(socketRef.current, event, payload);
      if (!res.ok) reportError(`${label}: ${res.error ?? pick(lang, 'Action rejected.', 'คำสั่งถูกปฏิเสธ')}`);
    } catch (err) {
      reportError(`${label}: ${errorText(err, pick(lang, 'Connection problem.', 'การเชื่อมต่อมีปัญหา'))}`);
    }
  };

  if (!view) {
    return (
      <main className="host-main">
        <div className="room-bar">
          <div className="room-bar-main">
            <div className="room-code-block">
              <span className="room-code-label">{pick(lang, 'Room code', 'รหัสห้อง')}</span>
              <span className="room-code-value">{code}</span>
            </div>
          </div>
          <div className="room-bar-actions">
            <button
              type="button"
              className="btn btn-ghost"
              title={pick(lang, 'Back to dashboard', 'กลับแดชบอร์ด')}
              onClick={() => navigate('/host')}
            >
              <Icon name="arrow-left" size={16} />
              <span className="room-bar-back">{pick(lang, 'Dashboard', 'แดชบอร์ด')}</span>
            </button>
          </div>
        </div>
        <section className="panel" role="status" aria-live="polite">
          <div className="skeleton">
            <div className="sk-line sk-title" />
            <div className="sk-line" />
            <div className="sk-line sk-short" />
            <div className="sk-card" />
            <div className="sk-card" />
          </div>
          <p className="muted small" style={{ marginTop: '16px' }}>
            {pick(lang, 'Connecting to the room…', 'กำลังเชื่อมต่อห้อง…')}
          </p>
        </section>
        <ToastViewport closeLabel={pick(lang, 'Dismiss notification', 'ปิดการแจ้งเตือน')} />
      </main>
    );
  }

  return (
    <main className="host-main">
      <PhaseCurtain phase={view.phase} lang={lang} />
      {rewind > 0 && <span className="rewind-wash" key={rewind} aria-hidden="true" />}
      <div className="room-bar">
        <div className="room-bar-main">
          <button
            type="button"
            className="room-code-block room-code-button"
            aria-haspopup="dialog"
            title={pick(lang, 'Show the invite', 'แสดงคำเชิญ')}
            onClick={() => setInviting(true)}
          >
            <span className="room-code-label">{pick(lang, 'Room code', 'รหัสห้อง')}</span>
            <span className="room-code-value">
              {view.roomCode ?? code}
              <Icon name="qr" size={18} />
            </span>
          </button>
        </div>
        <PhaseTrack phase={view.phase} round={view.round} lang={lang} />
        <div className="room-bar-actions">
          <button
            type="button"
            className="btn btn-ghost"
            title={pick(lang, 'Back to dashboard', 'กลับแดชบอร์ด')}
            onClick={() => navigate('/host')}
          >
            <Icon name="arrow-left" size={16} />
            <span className="room-bar-back">{pick(lang, 'Dashboard', 'แดชบอร์ด')}</span>
          </button>
          {view.canUndo && view.phase !== 'LOBBY' && (
            <button
              type="button"
              className="btn btn-ghost btn-undo"
              title={pick(lang, 'Go back one step, on every screen', 'ย้อนกลับหนึ่งขั้นตอนในทุกหน้าจอ')}
              onClick={() => {
                setRewind((n) => n + 1);
                void send('moderator.override', { action: 'undo' });
              }}
            >
              <Icon name="undo" size={16} />
              <span className="room-bar-back">{pick(lang, 'Undo', 'ย้อนกลับ')}</span>
            </button>
          )}
          <button
            type="button"
            className={confirmLeave ? 'btn btn-danger' : 'btn btn-ghost'}
            title={pick(lang, 'Leave room', 'ออกจากห้อง')}
            onClick={() => {
              if (!confirmLeave) {
                setConfirmLeave(true);
                window.setTimeout(() => setConfirmLeave(false), 3500);
                return;
              }
              void (async () => {
                try {
                  await emitAck(socketRef.current, 'room.leave', {});
                } catch {
                  /* the room may already be gone */
                }
                storage.markHostRoomEnded(code);
                setView(null);
                navigate('/host');
              })();
            }}
          >
            {confirmLeave ? (
              pick(lang, 'Confirm?', 'ยืนยัน?')
            ) : (
              <>
                <Icon name="leave" size={16} />
                <span className="room-bar-back">{pick(lang, 'Leave room', 'ออกจากห้อง')}</span>
              </>
            )}
          </button>
        </div>
      </div>
      {phaseBanner && (
        <div className="phase-banner host-phase-banner" key={phaseBanner} role="status" aria-live="polite">
          <MoonMark size={22} />
          <span>{phaseBanner}</span>
        </div>
      )}
      <InviteDialog
        open={inviting}
        code={view.roomCode ?? code}
        phase={view.phase}
        lang={lang}
        onClose={() => setInviting(false)}
      />
      <VoicePanel auth={{ code, moderatorSession }} view={view} lang={lang} send={send} />
      {view.phase === 'LOBBY' ? (
        <LobbyPanel view={view} lang={lang} send={send} onInvite={() => setInviting(true)} />
      ) : view.phase === 'ENDED' ? (
        <EndPanel view={view} lang={lang} send={send} auth={{ code, moderatorSession }} />
      ) : (
        <ConsolePanel
          view={view}
          lang={lang}
          send={send}
          deathIds={deathIds}
          setDeathIds={setDeathIds}
        />
      )}
      {/* During play the ghost chat and the log sit beside the players, in ConsolePanel. */}
      {view.phase === 'ENDED' && <GhostChat chat={view.ghostChat} lang={lang} />}
      {(view.phase === 'ENDED' || (view.phase === 'LOBBY' && view.log.length > 0)) && (
        <EventLog view={view} lang={lang} send={send} />
      )}
      <ToastViewport closeLabel={pick(lang, 'Dismiss notification', 'ปิดการแจ้งเตือน')} />
    </main>
  );
}

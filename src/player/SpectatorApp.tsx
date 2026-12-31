import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ApiError,
  checkRoom,
  createRoomSocket,
  normalizeCode,
  type RoomSocket,
  storage,
  timerRemaining,
  type Language,
  type PlayerView,
  type SpectatorView,
  type StateSyncPayload
} from '../api';
import { phaseBannerText, phaseWord, pick, winnerLabel } from '../i18n';
import { Seat } from '../components/Avatar';
import { BrandMark, Icon, LangToggle } from '../components/ui';
import { TimerRing } from '../components/TimerRing';
import { VoteBars } from '../components/VoteBars';
import { ForbiddenPage, NotFoundPage } from '../components/StatusPage';
import { ROOM_CODE_LENGTH } from '../../shared/constants';
import { EmberBurst, PhaseCurtain } from '../components/motion';
import { WinnerConfetti } from '../components/Confetti';
import { toast, ToastViewport } from '../components/Toast';
import { VoteOutReveal, useVoteOut } from '../components/VoteOutReveal';
import { momentOf, useGameSounds } from '../sound';
import { SoundToggle } from '../components/SoundToggle';
import { Awards } from '../components/Awards';
import { StatsButton } from '../components/StatsDialog';
import { VoiceDock } from '../voice/VoiceDock';
import { useVoice } from '../voice/useVoice';

export default function SpectatorApp() {
  const params = useParams();
  const navigate = useNavigate();
  const rawCode = (params.code ?? '').trim();
  const code = normalizeCode(rawCode);
  const session = code ? storage.getSpectatorSession(code) : null;
  const spectatorToken = session?.token ?? null;
  const [lang, setLangState] = useState<Language>(() => storage.getLang());
  const [gate, setGate] = useState<'idle' | 'checking' | 'missing' | 'direct'>(
    session ? 'idle' : rawCode ? (code.length === ROOM_CODE_LENGTH ? 'checking' : 'missing') : 'idle'
  );
  const [missingCode, setMissingCode] = useState(code.length === ROOM_CODE_LENGTH ? '' : rawCode.slice(0, 12));
  const [view, setView] = useState<SpectatorView | null>(null);
  const [online, setOnline] = useState(false);
  const [hostAway, setHostAway] = useState(false);
  const voteOut = useVoteOut(view?.voteOut);
  useGameSounds(
    useMemo(() => momentOf(view), [view]),
    Boolean(voteOut.current)
  );
  const voice = useVoice({ code, spectatorToken: spectatorToken ?? undefined }, view?.voice);
  const [closed, setClosed] = useState(false);
  const [authLost, setAuthLost] = useState(false);
  const [, setError] = useState('');
  const [phaseBanner, setPhaseBanner] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const socketRef = useRef<RoomSocket | null>(null);
  const prevPhase = useRef<PlayerView['phase'] | null>(null);
  const bannerTimer = useRef<number | null>(null);

  useEffect(() => {
    const url = `/watch/${code}`;
    if (window.location.pathname !== url) window.history.replaceState({ roomGuard: true }, '', url);
    window.history.pushState({ roomGuard: true }, '', url);
    const onPop = () => window.history.pushState({ roomGuard: true }, '', url);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [code]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (spectatorToken || !rawCode) {
      setGate('idle');
      return;
    }
    if (code.length !== ROOM_CODE_LENGTH) {
      setMissingCode(rawCode.slice(0, 12));
      setGate('missing');
      return;
    }
    let cancelled = false;
    setGate('checking');
    checkRoom(code)
      .then(() => {
        if (!cancelled) setGate('direct');
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
          setMissingCode(code);
          setGate('missing');
        } else {
          setGate('idle');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [rawCode, code, spectatorToken]);

  useEffect(() => {
    if (!spectatorToken) return;
    const current = storage.getLang();
    toast.info(pick(current, 'You are watching this game', 'คุณกำลังรับชมเกมนี้'), {
      key: 'watching',
      duration: 7000,
      description: pick(
        current,
        'The moderator can add you as a player when the next one starts.',
        'ผู้ดำเนินเกมสามารถเพิ่มคุณเป็นผู้เล่นเมื่อเริ่มเกมถัดไป'
      )
    });
  }, [spectatorToken]);

  useEffect(() => {
    if (!code || !spectatorToken) return;
    const socket = createRoomSocket({ code, spectatorToken });
    socketRef.current = socket;
    socket.on('connect', () => {
      setOnline(true);
      setAuthLost(false);
      setError('');
    });
    socket.on('disconnect', () => setOnline(false));
    socket.on('moderator.presence', (payload: { away: boolean }) => setHostAway(payload.away));
    socket.on('state.sync', (payload: StateSyncPayload) => {
      if (payload.role !== 'spectator' || !payload.view) return;
      const next = payload.view as SpectatorView;
      if (prevPhase.current && prevPhase.current !== next.phase) {
        setPhaseBanner(phaseBannerText(next.phase, storage.getLang()));
        if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
        bannerTimer.current = window.setTimeout(() => setPhaseBanner(''), 2600);
      }
      prevPhase.current = next.phase;
      setView(next);
    });
    socket.on('auth.error', (payload: { error?: string }) => {
      setAuthLost(true);
      setError(
        payload?.error ??
          pick(
            storage.getLang(),
            'Could not connect as a spectator.',
            'ไม่สามารถเชื่อมต่อในฐานะผู้ชมได้'
          )
      );
      socket.disconnect();
    });
    socket.on('spectator.promoted', (payload: { playerId: string }) => {
      storage.savePlayerSession(code, { playerId: payload.playerId, token: spectatorToken });
      storage.clearSpectatorSession(code);
      navigate(`/join/${code}`, { replace: true });
    });
    socket.on('room.closed', () => {
      setClosed(true);
      setOnline(false);
      socket.disconnect();
    });
    return () => {
      socket.disconnect();
      socketRef.current = null;
      if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
    };
  }, [code, spectatorToken, navigate]);

  const setLang = (next: Language) => {
    storage.setLang(next);
    setLangState(next);
  };

  if (!session && gate === 'missing') {
    return <NotFoundPage code={missingCode} lang={lang} setLang={setLang} onHome={() => navigate('/')} />;
  }
  if (!session && gate === 'direct') {
    return (
      <ForbiddenPage
        lang={lang}
        setLang={setLang}
        reason="spectator"
        onHome={() => navigate('/')}
      />
    );
  }
  if (!session && gate === 'checking') {
    return (
      <main className="kicked-screen status-screen">
        <section className="kicked-card status-card" aria-live="polite">
          <BrandMark />
          <p className="eyebrow status-eyebrow">
            {pick(lang, `Checking room ${code}`, `กำลังตรวจสอบห้อง ${code}`)}
          </p>
        </section>
      </main>
    );
  }

  if (closed) {
    return (
      <div className="kicked-screen">
        <div className="kicked-card" role="alert">
          <BrandMark />
          <div className="kicked-icon">
            <Icon name="moon" size={28} />
          </div>
          <h1>{pick(lang, 'The room has closed', 'ห้องถูกปิดแล้ว')}</h1>
          <p>{pick(lang, 'Please join a new room to keep watching.', 'กรุณาเข้าห้องใหม่เพื่อรับชมต่อ')}</p>
          <button type="button" className="btn btn-primary btn-block" onClick={() => navigate('/')}>
            {pick(lang, 'Join a new room', 'เข้าร่วมห้องใหม่')}
          </button>
        </div>
      </div>
    );
  }

  if (authLost) {
    return <ForbiddenPage lang={lang} setLang={setLang} reason="link" onHome={() => navigate('/')} />;
  }

  if (!session && !closed) {
    return <ForbiddenPage lang={lang} setLang={setLang} reason="spectator" onHome={() => navigate('/')} />;
  }

  const phase = view?.phase ?? 'LOBBY';
  const remaining = view?.day ? timerRemaining(view.day, phase, now) : null;
  const ended = phase === 'ENDED';

  return (
    <div className="pl-shell">
      <PhaseCurtain phase={phase} lang={lang} hold={Boolean(voteOut.current)} />
      <VoteOutReveal voteOut={voteOut.current} lang={lang} onClose={voteOut.dismiss} />
      <header className="pl-header">
        <BrandMark />
        <div className="pl-header-right">
          <span className="pill pill-accent">{pick(lang, 'Spectating', 'กำลังรับชม')}</span>
          <SoundToggle lang={lang} />
          <LangToggle lang={lang} onChange={setLang} />
        </div>
      </header>
      <main className="pl-main" aria-live="polite">
        <h1 className="sr-only">{pick(lang, 'Spectator view', 'มุมมองผู้ชม')}</h1>
        {!online && view && (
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
        {phaseBanner && (
          <div className="phase-banner" key={phaseBanner} role="status">
            {phaseBanner}
          </div>
        )}
        <VoiceDock voice={voice} rules={view?.voice} lang={lang} hostName={pick(lang, 'Moderator', 'ผู้ดำเนินเกม')} />
        <section className="pl-statusbar">
          <div className="pl-status-text">
            <span className="pl-status-phase">
              {phaseWord(phase, lang)}
              {view?.round && phase !== 'LOBBY' && !ended ? ` ${view.round}` : ''}
            </span>
            <span className="pl-status-sub">{pick(lang, `Room ${code}`, `ห้อง ${code}`)}</span>
          </div>
          {remaining !== null && (
            <TimerRing
              remainingMs={remaining}
              totalMs={view?.day?.timerTotalMs}
              paused={view?.day?.paused}
              compact
              label={pick(lang, 'Time remaining', 'เวลาที่เหลือ')}
            />
          )}
        </section>

        {!view && online && (
          <div className="pl-wait" role="status">
            {pick(lang, 'Connecting to the game…', 'กำลังเชื่อมต่อกับเกม…')}
          </div>
        )}

        {view && phase === 'NIGHT' && (
          <section className="pl-card pl-night-wait">
            <h2 className="pl-title">{pick(lang, 'The village is asleep', 'ชาวบ้านหลับใหล')}</h2>
            <p className="muted">
              {lang === 'th' ? view.night?.labelTh : view.night?.labelEn}
              {view.night ? ` · ${view.night.stepIndex + 1}/${view.night.stepCount}` : ''}
            </p>
            <p className="pl-wait-line">
              {pick(lang, 'You are watching. Secret night choices stay private.', 'คุณกำลังรับชม ตัวเลือกกลางคืนเป็นความลับ')}
            </p>
          </section>
        )}

        {view && phase === 'DEALING' && (
          <section className="pl-card pl-night-wait">
            <h2 className="pl-title">{pick(lang, 'Roles are being dealt', 'กำลังแจกบทบาท')}</h2>
            <p className="muted">{pick(lang, 'Players are looking at their role cards.', 'ผู้เล่นกำลังดูการ์ดบทบาทของตนเอง')}</p>
          </section>
        )}

        {view && phase === 'DAWN_REVIEW' && (
          <section className="pl-card pl-night-wait">
            <h2 className="pl-title">{pick(lang, 'The night is over', 'จบกลางคืนแล้ว')}</h2>
            <p className="muted">{pick(lang, 'Waiting for the moderator to review the night.', 'รอผู้ดำเนินเกมตรวจสอบผลกลางคืน')}</p>
          </section>
        )}

        {view && (phase === 'DAY' || phase === 'VOTING') && view.day && (
          <section className="pl-card">
            {view.day.nomination ? (
              <>
                <div>
                  <h2 className="pl-title">
                    {view.day.nomination.seconderName
                      ? pick(lang, `Vote on ${view.day.nomination.nomineeName}`, `โหวต ${view.day.nomination.nomineeName}`)
                      : pick(lang, `${view.day.nomination.nomineeName} is nominated`, `${view.day.nomination.nomineeName} ถูกเสนอชื่อ`)}
                  </h2>
                  <p className="small muted">
                    {pick(lang, 'Nominated by', 'เสนอชื่อโดย')} {view.day.nomination.nominatorName}
                    {' · '}
                    {view.day.nomination.seconderName
                      ? `${pick(lang, 'seconded by', 'รับรองโดย')} ${view.day.nomination.seconderName}`
                      : pick(lang, 'waiting for a second', 'รอการรับรอง')}
                  </p>
                </div>
                <VoteBars
                  live={view.day.nomination.live}
                  die={view.day.nomination.die}
                  eligible={view.day.nomination.eligibleCount}
                  lang={lang}
                  voted={view.day.nomination.totalVotes}
                />
              </>
            ) : (
              <div>
                <h2 className="pl-title">{pick(lang, 'The village is talking', 'หมู่บ้านกำลังพูดคุยกัน')}</h2>
                <p className="small muted">{pick(lang, 'No player is nominated right now.', 'ยังไม่มีการเสนอชื่อผู้เล่น')}</p>
              </div>
            )}
            {view.day.endVote.votes > 0 && (
              <p className="small muted">
                {pick(lang, 'Votes to end the day', 'โหวตจบกลางวัน')}: {view.day.endVote.votes}/{view.day.endVote.needed}
              </p>
            )}
            {view.day.lastVoteResult && (
              <p className="small muted">
                {pick(lang, 'Last vote', 'ผลโหวตล่าสุด')}:{' '}
                {view.day.lastVoteResult.eliminated
                  ? `${view.players.find((p) => p.id === view.day?.lastVoteResult?.nomineeId)?.name ?? ''} ${pick(lang, 'was voted out', 'ถูกโหวตให้ออก')}`
                  : view.day.lastVoteResult.princeSurvived
                    ? pick(lang, 'The Prince survived', 'เจ้าชายรอดชีวิต')
                    : pick(lang, 'No one was removed', 'ไม่มีใครถูกขับออก')}
              </p>
            )}
          </section>
        )}

        {view && ended && view.game && (
          <section className="pl-card pl-result-hero">
            <span className="eyebrow">{pick(lang, 'Game over', 'จบเกม')}</span>
            {!voteOut.current && (
              <>
                <EmberBurst winner={view.game.winner} />
                <WinnerConfetti winner={view.game.winner} />
              </>
            )}
            <h2 className="pl-title">{winnerLabel(view.game.winner, lang)}</h2>
            <p className="muted">
              {lang === 'th' ? view.game.endedReasonTh : view.game.endedReasonEn}
            </p>
            {spectatorToken && <StatsButton auth={{ code, spectatorToken }} lang={lang} />}
          </section>
        )}
        {view?.game && (
          <Awards awards={view.game.awards} lang={lang} nameOf={(id) => view.players.find((p) => p.id === id)?.name ?? id} />
        )}

        {view && (
          <section className="pl-card">
            <div className="village-roster-head">
              <h3>{pick(lang, 'The village', 'หมู่บ้าน')}</h3>
              <span className="muted small tabular">
                {pick(
                  lang,
                  `${view.players.filter((p) => p.alive).length} of ${view.players.length} alive`,
                  `มีชีวิต ${view.players.filter((p) => p.alive).length} จาก ${view.players.length}`
                )}
              </span>
            </div>
            {!ended && view.roleAccess !== 'approved' && (
              <p className="small muted spectator-access" role="status">
                {view.roleAccess === 'pending'
                  ? pick(lang, 'Roles appear once the moderator approves you.', 'บทบาทจะแสดงเมื่อผู้ดำเนินเกมอนุมัติคุณ')
                  : pick(lang, 'The moderator is keeping roles hidden from you.', 'ผู้ดำเนินเกมไม่เปิดเผยบทบาทให้คุณเห็น')}
              </p>
            )}
            <ul className="seat-grid">
              {view.players.map((player) => (
                <li key={player.id} className="seat-tile" data-dead={!player.alive || undefined}>
                  <Seat player={player} />
                  <span className="seat-tile-copy">
                    <span className="seat-tile-name">{player.name}</span>
                    {(player.roleNameEn || !player.alive) && (
                      <span className="seat-tile-note">
                        {[
                          lang === 'th' ? player.roleNameTh : player.roleNameEn,
                          !player.alive && pick(lang, 'Dead', 'เสียชีวิต')
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <ToastViewport closeLabel={pick(lang, 'Dismiss notification', 'ปิดการแจ้งเตือน')} />
    </div>
  );
}

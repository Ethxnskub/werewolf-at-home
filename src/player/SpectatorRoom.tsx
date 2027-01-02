import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Language, SpectatorView } from '../api';
import { Awards } from '../components/Awards';
import { DayRing } from '../components/clock';
import { ChatButton, ChatPanel, quickReplies } from '../components/Chat';
import { GameStory } from '../components/GameStory';
import { RoleReveal } from '../components/RoleReveal';
import { endSections, SectionNav } from '../components/SectionNav';
import { WinnerConfetti } from '../components/Confetti';
import { DeathReveal, useAnnouncements } from '../components/DeathReveal';
import { HunterAim } from '../components/HunterAim';
import { LetterCard } from '../components/LetterCard';
import { EmberBurst, PhaseCurtain } from '../components/motion';
import { PlayerName } from '../components/PlayerName';
import { SoundToggle } from '../components/SoundToggle';
import { StatsButton } from '../components/StatsDialog';
import { ForbiddenPage } from '../components/StatusPage';
import { toast, ToastViewport } from '../components/Toast';
import { BrandMark, Icon, LangToggle } from '../components/ui';
import { VoteBars } from '../components/VoteBars';
import { lastVoteText, phaseBannerText, phaseWord, pick, winnerLabel } from '../i18n';
import { fullNameFinder, personFinder, withPictures } from '../players';
import { ConnectionNotice, GameStopped } from '../room/RoomStatus';
import { useBackGuard, usePhaseBanner, useRoom, useStoppedGame } from '../room/useRoom';
import { useLeavers } from '../room/useLeavers';
import { AwayNotice } from '../components/AwayNotice';
import { useSend } from '../room/useSend';
import { momentOf, useGameSounds, useLastSeconds } from '../sound';
import { storage } from '../storage';
import { timerRemaining } from '../time';
import { useVoice } from '../voice/useVoice';
import { VoiceDock } from '../voice/VoiceDock';
import { VillageRoster } from './VillageRoster';

/** What a watcher sees. They follow everything that is public, and choose nothing. */
export function SpectatorRoom({
  code,
  token,
  lang,
  setLang,
  onHome
}: {
  code: string;
  token: string;
  lang: Language;
  setLang: (lang: Language) => void;
  onHome: () => void;
}) {
  const navigate = useNavigate();
  const auth = useMemo(() => ({ code, spectatorToken: token }), [code, token]);
  const { view, late, changing, online, hostAway, departure, act } = useRoom<SpectatorView>(auth);
  const send = useSend(act, lang, (title, description) =>
    toast.add({ key: 'watching', variant: 'error', title, description, duration: 6000 })
  );
  const death = useAnnouncements(view);
  const voice = useVoice(auth, view?.voice);
  const phase = view?.phase ?? 'LOBBY';
  const youId = storage.getSpectatorSession(code)?.playerId;
  const banner = usePhaseBanner(view?.phase, { ms: 2600 });
  const bannerText = banner && phaseBannerText(banner, lang);
  const stopped = useStoppedGame(view?.phase);
  useBackGuard(`/watch/${code}`);
  useLastSeconds(view?.day, view?.phase);
  useLeavers(view, lang);
  useGameSounds(
    useMemo(() => momentOf(view), [view]),
    { hold: Boolean(death.current), late }
  );

  useEffect(() => {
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
  }, []);

  // The moderator gave this watcher a seat in the next game: same token, another screen.
  useEffect(() => {
    if (departure?.reason !== 'promoted') return;
    storage.savePlayerSession(code, { playerId: departure.playerId, token });
    storage.clearSpectatorSession(code);
    navigate(`/join/${code}`, { replace: true });
  }, [departure, code, token, navigate]);

  if (departure?.reason === 'refused') return <ForbiddenPage lang={lang} setLang={setLang} reason="link" onHome={onHome} />;
  if (departure?.reason === 'closed') {
    return (
      <div className="kicked-screen">
        <div className="kicked-card" role="alert">
          <BrandMark />
          <div className="kicked-icon">
            <Icon name="moon" size={28} />
          </div>
          <h1>{pick(lang, 'The room has closed', 'ห้องถูกปิดแล้ว')}</h1>
          <p>{pick(lang, 'Please join a new room to keep watching.', 'กรุณาเข้าห้องใหม่เพื่อรับชมต่อ')}</p>
          <button type="button" className="btn btn-primary btn-block" onClick={onHome}>
            {pick(lang, 'Join a new room', 'เข้าร่วมห้องใหม่')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pl-shell">
      <PhaseCurtain phase={phase} lang={lang} changing={changing} covered={Boolean(death.current)} late={late} />
      <DeathReveal death={death.current} lang={lang} onClose={death.dismiss} />
      <header className="pl-header">
        <BrandMark />
        <div className="pl-header-right">
          <span className="pill">{pick(lang, 'Spectating', 'กำลังรับชม')}</span>
          <SoundToggle lang={lang} />
          <LangToggle lang={lang} onChange={setLang} />
        </div>
      </header>
      <main className="pl-main" aria-live="polite">
        <h1 className="sr-only">{pick(lang, 'Spectator view', 'มุมมองผู้ชม')}</h1>
        {(online || view) && <ConnectionNotice online={online} hostAway={hostAway} lang={lang} />}
        {view && <AwayNotice view={view} lang={lang} />}
        {bannerText && (
          <div className="phase-banner" key={banner} role="status">
            {bannerText}
          </div>
        )}
        <VoiceDock
          voice={voice}
          rules={view?.voice}
          lang={lang}
          hostName={pick(lang, 'Moderator', 'ผู้ดำเนินเกม')}
          listed={view?.players ?? []}
        />
        <section className="pl-statusbar">
          <div className="pl-status-text">
            <span className="pl-status-phase">
              {phaseWord(phase, lang)}
              {view && phase !== 'LOBBY' && phase !== 'ENDED' ? ` ${view.round}` : ''}
            </span>
            <span className="pl-status-sub">{pick(lang, `Room ${code}`, `ห้อง ${code}`)}</span>
          </div>
          {view?.day && timerRemaining(view.day, phase, Date.now()) !== null && (
            <DayRing
              day={view.day}
              phase={phase}
              totalMs={view.day.timerTotalMs}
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

        {view && (
          <>
            {view.pendingHunterShot && <HunterAim shot={view.pendingHunterShot} lang={lang} />}
            <LetterCard letter={view.letter} lang={lang} />
            {stopped && <GameStopped lang={lang} />}
            <NowPlaying view={view} lang={lang} />
            {view.game && (
              <>
                <Ending game={view.game} auth={auth} hold={Boolean(death.current)} lang={lang} />
                <SectionNav label={pick(lang, 'Parts of this page', 'ส่วนต่าง ๆ ของหน้านี้')} sections={endSections(lang)} />
                <RoleReveal
                  id="end-cards"
                  players={withPictures(view.game.allRoles, view.players)}
                  winnerIds={view.game.winnerPlayerIds}
                  lang={lang}
                  hold={Boolean(death.current)}
                />
                {view.game.log && <GameStory id="end-story" log={view.game.log} cast={view.game.allRoles} lang={lang} />}
                <Awards id="end-awards" awards={view.game.awards} lang={lang} nameOf={fullNameFinder(view.players)} />
              </>
            )}
            {phase === 'LOBBY' || phase === 'ENDED' ? (
              <ChatPanel id="end-chat" chat={view.chat} lang={lang} youId={youId} send={send} quick={quickReplies(phase === 'LOBBY' ? 'lobby' : 'ended', 'player', lang)} />
            ) : (
              <ChatButton chat={view.chat} lang={lang} youId={youId} send={send} />
            )}
            {phase !== 'ENDED' && (
              <VillageRoster players={view.players} phase={phase} dawn={view.dawn} lang={lang}>
                {phase !== 'LOBBY' && view.roleAccess !== 'approved' && (
                  <p className="small muted spectator-access" role="status">
                    {view.roleAccess === 'pending'
                      ? pick(lang, 'Roles appear once the moderator approves you.', 'บทบาทจะแสดงเมื่อผู้ดำเนินเกมอนุมัติคุณ')
                      : pick(lang, 'The moderator is keeping roles hidden from you.', 'ผู้ดำเนินเกมไม่เปิดเผยบทบาทให้คุณเห็น')}
                  </p>
                )}
              </VillageRoster>
            )}
          </>
        )}
      </main>
      <ToastViewport closeLabel={pick(lang, 'Dismiss notification', 'ปิดการแจ้งเตือน')} />
    </div>
  );
}

/** What the village is doing right now. */
function NowPlaying({ view, lang }: { view: SpectatorView; lang: Language }) {
  const { night } = view;
  switch (view.phase) {
    case 'LOBBY':
      return (
        <section className="pl-card pl-night-wait">
          <h2 className="pl-title">{pick(lang, 'The next game is being set up', 'กำลังเตรียมเกมถัดไป')}</h2>
          <p className="muted">{pick(lang, 'Want to play? The moderator can give you a seat.', 'อยากเล่นด้วยไหม? ผู้ดำเนินเกมให้ที่นั่งคุณได้')}</p>
        </section>
      );
    case 'DEALING':
      return (
        <section className="pl-card pl-night-wait">
          <h2 className="pl-title">{pick(lang, 'Roles are being dealt', 'กำลังแจกบทบาท')}</h2>
          <p className="muted">{pick(lang, 'Players are looking at their role cards.', 'ผู้เล่นกำลังดูการ์ดบทบาทของตนเอง')}</p>
        </section>
      );
    case 'NIGHT':
      return (
        <section className="pl-card pl-night-wait">
          <h2 className="pl-title">{pick(lang, 'The village is asleep', 'ชาวบ้านหลับใหล')}</h2>
          <p className="muted">
            {night && `${pick(lang, night.labelEn, night.labelTh)} · ${night.stepIndex + 1}/${night.stepCount}`}
          </p>
          <p className="pl-wait-line">
            {pick(lang, 'You are watching. Secret night choices stay private.', 'คุณกำลังรับชม ตัวเลือกกลางคืนเป็นความลับ')}
          </p>
        </section>
      );
    case 'DAWN_REVIEW':
      return (
        <section className="pl-card pl-night-wait">
          <h2 className="pl-title">{pick(lang, 'The night is over', 'จบกลางคืนแล้ว')}</h2>
          <p className="muted">
            {view.settings.auto
              ? pick(lang, 'The day starts in a moment.', 'อีกสักครู่จะเริ่มกลางวัน')
              : pick(lang, 'Waiting for the moderator to review the night.', 'รอผู้ดำเนินเกมตรวจสอบผลกลางคืน')}
          </p>
        </section>
      );
    case 'DAY':
    case 'VOTING':
      return view.day && <Day day={view.day} players={view.players} lang={lang} />;
    default:
      return null;
  }
}

function Day({
  day: { nomination: nom, endVote, lastVoteResult },
  players,
  lang
}: {
  day: NonNullable<SpectatorView['day']>;
  players: SpectatorView['players'];
  lang: Language;
}) {
  const person = personFinder(players);
  const nominee = nom && <PlayerName {...person(nom.nomineeId, nom.nomineeName)} />;
  return (
    <section className="pl-card">
      {nom ? (
        <>
          <div>
            <h2 className="pl-title">
              {nom.seconderName
                ? <>{pick(lang, 'Vote on', 'โหวต')} {nominee}</>
                : <>{nominee} {pick(lang, 'is nominated', 'ถูกเสนอชื่อ')}</>}
            </h2>
            <p className="small muted">
              {pick(lang, 'Nominated by', 'เสนอชื่อโดย')} <PlayerName {...person(nom.nominatorId, nom.nominatorName)} />
              {' · '}
              {nom.seconderName
                ? <>{pick(lang, 'seconded by', 'รับรองโดย')} <PlayerName {...person(nom.seconderId, nom.seconderName)} /></>
                : pick(lang, 'waiting for a second', 'รอการรับรอง')}
            </p>
          </div>
          <VoteBars
            live={nom.live}
            die={nom.die}
            total={nom.eligibleCount}
            lang={lang}
            voted={nom.result ? undefined : { count: nom.totalVotes, of: nom.eligibleCount }}
          />
        </>
      ) : (
        <div>
          <h2 className="pl-title">{pick(lang, 'The village is talking', 'หมู่บ้านกำลังพูดคุยกัน')}</h2>
          <p className="small muted">{pick(lang, 'No player is nominated right now.', 'ยังไม่มีการเสนอชื่อผู้เล่น')}</p>
        </div>
      )}
      {endVote.votes > 0 && (
        <p className="small muted">
          {pick(lang, 'Votes to end the day', 'โหวตจบกลางวัน')}: {endVote.votes}/{endVote.needed}
        </p>
      )}
      {lastVoteResult && <p className="small muted">{lastVoteText(lastVoteResult, fullNameFinder(players), lang)}</p>}
    </section>
  );
}

function Ending({
  game,
  auth,
  hold,
  lang
}: {
  game: NonNullable<SpectatorView['game']>;
  auth: { code: string; spectatorToken: string };
  /** Keeps the celebration back until the last death has been announced. */
  hold: boolean;
  lang: Language;
}) {
  return (
    <section className="pl-card pl-result-hero">
      <span className="eyebrow">{pick(lang, 'Game over', 'จบเกม')}</span>
      {!hold && (
        <>
          <EmberBurst winner={game.winner} />
          <WinnerConfetti winner={game.winner} />
        </>
      )}
      <h2 className="pl-title">{winnerLabel(game.winner, lang)}</h2>
      <p className="muted">
        {lang === 'th' ? game.endedReasonTh : game.endedReasonEn}
      </p>
      <StatsButton auth={auth} lang={lang} />
    </section>
  );
}

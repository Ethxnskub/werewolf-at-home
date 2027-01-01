import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ApiError,
  checkRoom,
  createReconnectRequest,
  errorText,
  joinRoom,
  normalizeCode,
  pollReconnectRequest,
  spectateRoom,
  type Language,
  type StoredSession
} from '../api';
import { ROOM_CODE_LENGTH } from '../../shared/constants';
import { useLatest } from '../hooks';
import { pick } from '../i18n';
import { storage } from '../storage';
import { exitFromLine } from '../voice/microphone';
import { BrandMark, Icon, LangToggle } from '../components/ui';
import { AvatarPicker } from '../components/AvatarPicker';
import { CodeInput } from '../components/CodeInput';
import { ModeratorAccessCard } from '../components/ModeratorAccess';
import { InstallHint } from './InstallHint';
import { AccountBar } from '../account/AccountBar';
import { AccountCard } from '../account/AccountCard';
import { loginRequired, useAccount } from '../account/account';
import { ConnectingCard } from '../room/RoomStatus';

/** Someone who lost their session and asked the moderator for their seat. */
interface SeatRequest {
  code: string;
  requestId: string;
}

/** Waits for the moderator's answer: the seat, or null when they said no. */
function useSeatRequest(request: SeatRequest | null, onAnswer: (seat: StoredSession | null) => void): void {
  const answer = useLatest(onAnswer);
  useEffect(() => {
    if (!request) return;
    let stopped = false;
    const ask = async () => {
      const { status, playerId, token } = await pollReconnectRequest(request.code, request.requestId);
      if (stopped) return;
      if (status === 'approved' && playerId && token) answer.current({ playerId, token });
      else if (status === 'denied') answer.current(null);
    };
    // Failing to ask is no answer, so it just asks again.
    const poll = () => void ask().catch(() => undefined);
    poll();
    const timer = window.setInterval(poll, 2000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [request, answer]);
}

/** The people who have a seat in this room and are not there now. Nobody while the code is incomplete. */
function useAwayPlayers(input: string): string[] {
  const code = normalizeCode(input);
  const [away, setAway] = useState<string[]>([]);
  useEffect(() => {
    setAway([]);
    if (code.length !== ROOM_CODE_LENGTH) return;
    let cancelled = false;
    checkRoom(code).then(
      (room) => !cancelled && setAway(room.away ?? []),
      // Joining tells what is wrong with the code.
      () => undefined
    );
    return () => {
      cancelled = true;
    };
  }, [code]);
  return away;
}

/** Names to tap instead of typing them again letter by letter. */
function NamePicks({ label, names, value, onPick }: { label: string; names: string[]; value: string; onPick: (name: string) => void }) {
  if (names.length === 0) return null;
  return (
    <div className="name-picks" role="group" aria-label={label}>
      <span className="small muted">{label}</span>
      <div className="saved-row">
        {names.map((name) => (
          <button key={name} type="button" className="saved-chip name-pick" aria-pressed={name === value} onClick={() => onPick(name)}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

const FAN = ['villager', 'seer', 'werewolf', 'witch', 'hunter'];

/** The picture and the words around the form. */
function GateIntro({ lang }: { lang: Language }) {
  const [artLoaded, setArtLoaded] = useState(false);
  return (
    <>
      <div className="gate-backdrop" aria-hidden="true">
        <img
          className="gate-art"
          src="/generated/dusk-village.webp"
          alt=""
          decoding="async"
          data-loaded={artLoaded || undefined}
          onLoad={() => setArtLoaded(true)}
        />
      </div>
      <section className="gate-intro" aria-label={pick(lang, 'About the game', 'เกี่ยวกับเกม')}>
        <h1 className="gate-title">
          {lang === 'th' ? (
            <>
              หมู่บ้านหลับใหล <em>หมาป่าตื่นขึ้น</em>
            </>
          ) : (
            <>
              The village sleeps. <em>The wolves wake.</em>
            </>
          )}
        </h1>
        <p className="gate-lede">
          {pick(
            lang,
            'Take a seat at the table. Your secret role arrives on this phone, and every night choice is yours to make.',
            'นั่งลงที่โต๊ะ บทบาทลับของคุณจะมาถึงบนมือถือเครื่องนี้ และทุกการตัดสินใจในคืนนั้นเป็นของคุณ'
          )}
        </p>
        <div className="gate-fan" aria-hidden="true">
          {FAN.map((role) => (
            <img key={role} src={`/cards/role-${role}.webp`} alt="" width={296} height={402} loading="lazy" decoding="async" />
          ))}
        </div>
      </section>
    </>
  );
}

/** Takes a seat in a room, or a place to watch when the game has already begun. */
export function JoinScreen({
  lang,
  setLang,
  initialCode,
  onJoined,
  onRoomMissing
}: {
  lang: Language;
  setLang: (lang: Language) => void;
  initialCode: string;
  onJoined: (session: StoredSession & { code: string }) => void;
  onRoomMissing: (code: string) => void;
}) {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [picture, setPicture] = useState(() => storage.getPicture());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<{ field: 'code' | 'name'; text: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // A join link already carries the code, so only the name is left to type.
  const hasLinkCode = initialCode.length === ROOM_CODE_LENGTH;
  const [notice, setNotice] = useState('');
  const [reconnect, setReconnect] = useState<SeatRequest | null>(null);
  const savedCodes = storage.listPlayerCodes();
  const away = useAwayPlayers(code);
  const ownNames = storage.getNames().filter((known) => !away.includes(known));
  const pickName = (next: string) => {
    setName(next);
    setFieldError(null);
  };
  const navigate = useNavigate();
  const exit = exitFromLine();
  const { ready, on, account } = useAccount();
  const username = account?.username;
  useEffect(() => {
    // Whoever is logged in most likely plays as last time. One tap and they are in.
    if (username) setName((typed) => typed || (storage.getNames()[0] ?? ''));
  }, [username]);

  const enter = (roomCode: string, { playerId, token }: StoredSession) => {
    storage.savePlayerSession(roomCode, { playerId, token });
    onJoined({ code: roomCode, playerId, token });
  };

  const startReconnect = async (roomCode: string, playerName: string) => {
    try {
      const res = await createReconnectRequest(roomCode, playerName, lang);
      setReconnect({ code: roomCode, requestId: res.requestId });
    } catch (err) {
      setError(errorText(err, pick(lang, 'Could not request a reconnect.', 'ส่งคำขอ reconnect ไม่สำเร็จ')));
    }
  };

  // A game in progress takes no new players, so they watch until the next one.
  const watchUntilNextGame = async (roomCode: string, playerName: string) => {
    try {
      const res = await spectateRoom(roomCode, playerName, lang);
      storage.saveSpectatorSession(roomCode, { playerId: res.spectatorId, token: res.token });
      navigate(`/watch/${roomCode}`);
    } catch (err) {
      setError(errorText(err, pick(lang, 'Could not join as a spectator.', 'เข้าชมเกมไม่สำเร็จ')));
    }
  };

  useSeatRequest(reconnect, (answer) => {
    setReconnect(null);
    if (answer) enter(reconnect!.code, answer);
    else setNotice(pick(lang, 'The moderator denied the reconnect request.', 'ผู้ดำเนินเกมปฏิเสธคำขอ reconnect'));
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const roomCode = normalizeCode(code);
    const playerName = name.trim();
    if (roomCode.length !== ROOM_CODE_LENGTH) {
      setFieldError({
        field: 'code',
        text: pick(lang, `Enter the ${ROOM_CODE_LENGTH}-digit room code.`, `กรอกรหัสห้อง ${ROOM_CODE_LENGTH} หลัก`)
      });
      document.getElementById('room-code')?.focus();
      return;
    }
    if (!playerName) {
      setFieldError({ field: 'name', text: pick(lang, 'Enter your name.', 'กรอกชื่อของคุณ') });
      nameRef.current?.focus();
      return;
    }
    setBusy(true);
    setError('');
    setFieldError(null);
    setNotice('');
    storage.rememberName(playerName);
    try {
      const res = await joinRoom(roomCode, playerName, lang);
      enter(roomCode, res);
    } catch (err) {
      const code = err instanceof ApiError ? err.message : '';
      if (code === 'account_required') {
        loginRequired();
      } else if (code === 'name_taken' && on) {
        setFieldError({ field: 'name', text: pick(lang, 'Someone in this room has that nickname. Choose another.', 'มีคนในห้องใช้ชื่อเล่นนี้แล้ว เลือกชื่ออื่น') });
      } else if (code === 'name_taken') {
        setNotice(pick(lang, 'That name is already in the room. Asking the moderator to let you back in…', 'ชื่อนี้มีอยู่ในห้องแล้ว กำลังขออนุญาตกลับเข้าห้อง…'));
        await startReconnect(roomCode, playerName);
      } else if (code === 'not_found') {
        onRoomMissing(roomCode);
      } else if (code === 'room_full') {
        setError(pick(lang, 'This room is full.', 'ห้องนี้เต็มแล้ว'));
      } else if (code === 'already_started') {
        await watchUntilNextGame(roomCode, playerName);
      } else {
        setError(errorText(err, pick(lang, 'Could not join the room.', 'เข้าห้องไม่สำเร็จ')));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pl-shell">
      <header className="pl-header">
        <BrandMark />
        <LangToggle lang={lang} onChange={setLang} />
      </header>
      <main className="join-gate">
        <GateIntro lang={lang} />
        <div className="join-wrap">
          {exit && (
            <section className="pl-card inside-line">
              <span className="inside-line-icon" aria-hidden="true">
                <Icon name="mic-off" size={20} />
              </span>
              <p>
                <strong>{pick(lang, 'You are inside LINE', 'คุณเปิดเกมอยู่ใน LINE')}</strong>
                <span className="small muted">
                  {pick(lang, 'The microphone and the camera may not work here.', 'ไมโครโฟนและกล้องอาจใช้ไม่ได้ในนี้')}
                </span>
              </p>
              <a className="btn btn-block" href={exit}>
                {pick(lang, 'Open in the browser', 'เปิดในเบราว์เซอร์')}
                <Icon name="arrow-right" size={16} className="arrow" />
              </a>
            </section>
          )}
          {!ready ? (
            <section className="pl-card join-card" role="status" aria-live="polite">
              <ConnectingCard lang={lang} />
            </section>
          ) : on && !account ? (
            <AccountCard lang={lang} hasLinkCode={hasLinkCode} />
          ) : (
          <section className="pl-card join-card">
            <h2 className="join-heading">{pick(lang, 'Join a game', 'เข้าร่วมเกม')}</h2>
            <p className="muted">
              {hasLinkCode
                ? pick(lang, 'Your room code is filled in. Add your name to take a seat.', 'กรอกรหัสห้องให้แล้ว ใส่ชื่อของคุณเพื่อเข้าร่วม')
                : pick(lang, 'Ask the moderator for the 6-digit room code.', 'ขอรหัสห้อง 6 หลักจากผู้ดำเนินเกม')}
            </p>
            {account && <AccountBar account={account} lang={lang} />}
            <form onSubmit={submit} noValidate>
              <div className="field">
                <label htmlFor="room-code">{pick(lang, 'Room code', 'รหัสห้อง')}</label>
                <CodeInput
                  id="room-code"
                  length={ROOM_CODE_LENGTH}
                  value={code}
                  invalid={fieldError?.field === 'code'}
                  describedBy={fieldError?.field === 'code' ? 'room-code-error' : undefined}
                  onChange={(next) => {
                    setCode(next);
                    setFieldError(null);
                  }}
                  onComplete={() => nameRef.current?.focus()}
                />
                {fieldError?.field === 'code' && (
                  <p className="field-error" id="room-code-error" role="alert">
                    {fieldError.text}
                  </p>
                )}
              </div>
              <div className="field">
                <label htmlFor="join-name">{account ? pick(lang, 'Your nickname', 'ชื่อเล่นของคุณ') : pick(lang, 'Your name', 'ชื่อของคุณ')}</label>
                <input
                  id="join-name"
                  ref={nameRef}
                  className="input"
                  autoFocus={hasLinkCode}
                  aria-invalid={fieldError?.field === 'name' || undefined}
                  aria-describedby={fieldError?.field === 'name' ? 'join-name-error' : undefined}
                  autoComplete="nickname"
                  enterKeyHint="go"
                  maxLength={24}
                  placeholder={pick(lang, 'The name the village knows you by', 'ชื่อที่ชาวบ้านเรียกคุณ')}
                  value={name}
                  onChange={(e) => pickName(e.target.value)}
                />
                {fieldError?.field === 'name' && (
                  <p className="field-error" id="join-name-error" role="alert">
                    {fieldError.text}
                  </p>
                )}
                <NamePicks
                  label={pick(lang, 'Coming back to this room? Tap your name', 'กลับเข้าห้องนี้? แตะชื่อของคุณ')}
                  names={away}
                  value={name}
                  onPick={pickName}
                />
                <NamePicks
                  label={pick(lang, 'Names you used on this device', 'ชื่อที่เคยใช้ในเครื่องนี้')}
                  names={ownNames}
                  value={name}
                  onPick={pickName}
                />
              </div>
              <AvatarPicker
                name={name}
                picture={picture}
                lang={lang}
                onChange={(next) => {
                  storage.setPicture(next);
                  setPicture(next);
                }}
              >
                <span className="small muted">
                  {pick(lang, 'Your picture. Without one, your initials show.', 'รูปของคุณ หากไม่มีจะแสดงตัวอักษรย่อ')}
                </span>
              </AvatarPicker>
              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy || Boolean(reconnect)}>
                {busy ? pick(lang, 'Joining…', 'กำลังเข้าห้อง…') : pick(lang, 'Enter the village', 'เข้าร่วม')}
                {!busy && !reconnect && <Icon name="arrow-right" size={18} className="arrow" />}
              </button>
            </form>
            {notice && (
              <p className="pl-banner warn" role="status">
                {notice}
              </p>
            )}
            {reconnect && (
              <p className="muted small" role="status" style={{ marginTop: '12px' }}>
                {pick(lang, 'Waiting for the moderator to approve…', 'รอผู้ดำเนินเกมอนุมัติ…')}
              </p>
            )}
            {error && (
              <p className="error" role="alert" style={{ marginTop: '12px' }}>
                {error}
              </p>
            )}
          </section>
          )}
          <ModeratorAccessCard lang={lang} onUnlocked={() => navigate('/host')} />
          {savedCodes.length > 0 && (!on || account) && (
            <section className="pl-card">
              <h3 className="section-label">{pick(lang, 'Continue on this device', 'เล่นต่อในเครื่องนี้')}</h3>
              <div className="saved-row">
                {savedCodes.map((savedCode) => {
                  const saved = storage.getPlayerSession(savedCode);
                  return (
                    saved && (
                      <button
                        key={savedCode}
                        type="button"
                        className="saved-chip"
                        onClick={() => onJoined({ code: savedCode, ...saved })}
                      >
                        {pick(lang, 'Room', 'ห้อง')} <span>{savedCode}</span>
                        {saved.name && <span className="saved-chip-name">{saved.name}</span>}
                      </button>
                    )
                  );
                })}
              </div>
            </section>
          )}
          <InstallHint lang={lang} />
        </div>
      </main>
    </div>
  );
}

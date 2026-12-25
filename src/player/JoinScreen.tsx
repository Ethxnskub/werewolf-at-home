import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ApiError,
  createReconnectRequest,
  errorText,
  joinRoom,
  normalizeCode,
  pollReconnectRequest,
  spectateRoom,
  storage,
  type Language
} from '../api';
import { ROOM_CODE_LENGTH } from '../../shared/constants';
import { pick } from '../i18n';
import { BrandMark, Icon, LangToggle } from '../components/ui';
import { ModeratorAccessCard } from '../components/ModeratorAccess';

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
  onJoined: (session: { code: string; token: string; playerId: string }) => void;
  onRoomMissing: (code: string) => void;
}) {
  const [code, setCode] = useState(initialCode);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [canSpectate, setCanSpectate] = useState(false);
  const [reconnect, setReconnect] = useState<{ code: string; name: string; requestId: string } | null>(null);
  const savedCodes = storage.listPlayerCodes();
  const navigate = useNavigate();

  const startReconnect = async (roomCode: string, playerName: string) => {
    try {
      const res = await createReconnectRequest(roomCode, playerName, lang);
      setReconnect({ code: roomCode, name: playerName, requestId: res.requestId });
    } catch (err) {
      setError(errorText(err, pick(lang, 'Could not request a reconnect.', 'ส่งคำขอ reconnect ไม่สำเร็จ')));
    }
  };

  useEffect(() => {
    if (!reconnect) return;
    let stopped = false;
    const tick = async () => {
      try {
        const res = await pollReconnectRequest(reconnect.code, reconnect.requestId);
        if (stopped) return;
        if (res.status === 'approved' && res.token && res.playerId) {
          storage.savePlayerSession(reconnect.code, { playerId: res.playerId, token: res.token });
          setReconnect(null);
          onJoined({ code: reconnect.code, playerId: res.playerId, token: res.token });
        } else if (res.status === 'denied') {
          setReconnect(null);
          setNotice(pick(lang, 'The moderator denied the reconnect request.', 'ผู้ดำเนินเกมปฏิเสธคำขอ reconnect'));
        }
      } catch {
        /* keep polling while the moderator decides */
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 2000);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [reconnect, lang, onJoined]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const roomCode = normalizeCode(code);
    const playerName = name.trim();
    if (roomCode.length !== ROOM_CODE_LENGTH) {
      setError(
        pick(lang, `Enter the ${ROOM_CODE_LENGTH}-digit room code.`, `กรอกรหัสห้อง ${ROOM_CODE_LENGTH} หลัก`)
      );
      return;
    }
    if (!playerName) {
      setError(pick(lang, 'Enter your name.', 'กรอกชื่อของคุณ'));
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await joinRoom(roomCode, playerName, lang);
      storage.savePlayerSession(roomCode, { playerId: res.playerId, token: res.token });
      setCanSpectate(false);
      onJoined({ code: roomCode, playerId: res.playerId, token: res.token });
      navigate(`/join/${roomCode}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.message === 'name_taken') {
        setNotice(pick(lang, 'That name is already in the room. Asking the moderator to let you back in…', 'ชื่อนี้มีอยู่ในห้องแล้ว กำลังขออนุญาตกลับเข้าห้อง…'));
        await startReconnect(roomCode, playerName);
      } else if (err instanceof ApiError && err.message === 'not_found') {
        onRoomMissing(roomCode);
      } else if (err instanceof ApiError && err.message === 'room_full') {
        setError(pick(lang, 'This room is full.', 'ห้องนี้เต็มแล้ว'));
      } else if (err instanceof ApiError && err.message === 'already_started') {
        setCanSpectate(true);
        setError(
          pick(
            lang,
            'This game has already started. You can watch as a spectator instead.',
            'เกมนี้เริ่มแล้ว คุณสามารถเข้าชมในฐานะผู้ชมได้'
          )
        );
      } else {
        setError(errorText(err, pick(lang, 'Could not join the room.', 'เข้าห้องไม่สำเร็จ')));
      }
    } finally {
      setBusy(false);
    }
  };

  const startSpectating = async () => {
    const roomCode = normalizeCode(code);
    if (roomCode.length !== ROOM_CODE_LENGTH) {
      setError(pick(lang, `Enter the ${ROOM_CODE_LENGTH}-digit room code.`, `กรอกรหัสห้อง ${ROOM_CODE_LENGTH} หลัก`));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const spectatorName = name.trim() || pick(lang, 'Watcher', 'ผู้ชม');
      const res = await spectateRoom(roomCode, spectatorName, lang);
      storage.saveSpectatorSession(roomCode, { playerId: res.spectatorId, token: res.token });
      navigate(`/watch/${roomCode}`);
    } catch (err) {
      if (err instanceof ApiError && err.message === 'not_started') {
        setError(pick(lang, 'This game has not started yet. Join as a player first.', 'เกมนี้ยังไม่เริ่ม เข้าร่วมเป็นผู้เล่นก่อน'));
      } else if (err instanceof ApiError && err.message === 'not_found') {
        onRoomMissing(roomCode);
      } else {
        setError(errorText(err, pick(lang, 'Could not join as a spectator.', 'เข้าชมเกมไม่สำเร็จ')));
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
            <img src="/cards/role-villager.jpg" alt="" width={296} height={402} loading="lazy" decoding="async" />
            <img src="/cards/role-seer.jpg" alt="" width={296} height={402} loading="lazy" decoding="async" />
            <img src="/cards/role-werewolf.jpg" alt="" width={296} height={402} decoding="async" />
            <img src="/cards/role-witch.jpg" alt="" width={296} height={402} loading="lazy" decoding="async" />
            <img src="/cards/role-hunter.jpg" alt="" width={296} height={402} loading="lazy" decoding="async" />
          </div>
          <ol className="gate-steps">
            <li className="gate-step">
              <span className="gate-step-num">01</span>
              <strong>{pick(lang, 'Enter the code', 'กรอกรหัสห้อง')}</strong>
              <span>
                {pick(lang, 'Type the six digits from the host and pick a name.', 'กรอกรหัส 6 หลักจากผู้ดำเนินเกม แล้วตั้งชื่อของคุณ')}
              </span>
            </li>
            <li className="gate-step">
              <span className="gate-step-num">02</span>
              <strong>{pick(lang, 'Get your role', 'รับบทบาทลับ')}</strong>
              <span>{pick(lang, 'Tap the card to see who you are. Only you see it.', 'แตะการ์ดเพื่อดูว่าคุณคือใคร มีเพียงคุณที่เห็น')}</span>
            </li>
            <li className="gate-step">
              <span className="gate-step-num">03</span>
              <strong>{pick(lang, 'Play the night', 'เล่นให้จบคืน')}</strong>
              <span>
                {pick(
                  lang,
                  'Choose on your phone at night, accuse and vote by day.',
                  'เลือกบนมือถือตอนกลางคืน กล่าวหาและโหวตตอนกลางวัน'
                )}
              </span>
            </li>
          </ol>
        </section>
        <div className="join-wrap">
          <section className="pl-card join-card">
            <h2 className="join-heading">{pick(lang, 'Join a game', 'เข้าร่วมเกม')}</h2>
            <p className="muted">{pick(lang, 'Enter the room code from the moderator and your name.', 'กรอกรหัสห้องจากผู้ดำเนินเกมและชื่อของคุณ')}</p>
            <form onSubmit={submit} noValidate>
              <div className="field">
                <label htmlFor="join-code">{pick(lang, 'Room code', 'รหัสห้อง')}</label>
                <input
                  id="join-code"
                  className="input input-code"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  enterKeyHint="next"
                  autoComplete="off"
                  placeholder="000000"
                  maxLength={ROOM_CODE_LENGTH}
                  value={code}
                  onChange={(e) => setCode(normalizeCode(e.target.value))}
                />
              </div>
              <div className="field">
                <label htmlFor="join-name">{pick(lang, 'Your name', 'ชื่อของคุณ')}</label>
                <input
                  id="join-name"
                  className="input"
                  autoComplete="nickname"
                  enterKeyHint="go"
                  maxLength={24}
                  placeholder={pick(lang, 'The name the village knows you by', 'ชื่อที่ชาวบ้านเรียกคุณ')}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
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
            {canSpectate && (
              <button
                type="button"
                className="btn btn-block"
                style={{ marginTop: '12px' }}
                disabled={busy}
                onClick={() => void startSpectating()}
              >
                <Icon name="eye" size={18} />
                {pick(lang, 'Watch as spectator', 'เข้าชมในฐานะผู้ชม')}
              </button>
            )}
          </section>
          <ModeratorAccessCard lang={lang} onUnlocked={() => navigate('/host')} />
          {savedCodes.length > 0 && (
            <section className="pl-card">
              <h3 className="section-label">{pick(lang, 'Continue on this device', 'เล่นต่อในเครื่องนี้')}</h3>
              <div className="saved-row">
                {savedCodes.map((savedCode) => (
                  <button
                    key={savedCode}
                    type="button"
                    className="saved-chip"
                    onClick={() => {
                      const saved = storage.getPlayerSession(savedCode);
                      if (saved) onJoined({ code: savedCode, playerId: saved.playerId, token: saved.token });
                    }}
                  >
                    {pick(lang, 'Room', 'ห้อง')} <span>{savedCode}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}

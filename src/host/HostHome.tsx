import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, checkRoom, createRoom, createRoomSocket, emitAck, errorText, storage, type Language } from '../api';
import { phaseWord, pick } from '../i18n';
import { Icon, MoonMark } from '../components/ui';

type SavedRoomStatus =
  | { state: 'checking' }
  | { state: 'live'; phase: string; playerCount: number }
  | { state: 'ended' }
  | { state: 'error' };

export function HostHome({ lang, onForbidden }: { lang: Language; onForbidden?: () => void }) {
  const navigate = useNavigate();
  const [revealOnDeath, setReveal] = useState(true);
  const [amuletOn, setAmulet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<{ code: string } | null>(null);
  const [saved, setSaved] = useState<string[]>(() => storage.listHostCodes());
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [roomStatus, setRoomStatus] = useState<Record<string, SavedRoomStatus>>({});

  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDelete(null), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      const entries = await Promise.all(
        saved.filter((roomCode) => !storage.isHostRoomEnded(roomCode)).map(async (roomCode): Promise<[string, SavedRoomStatus]> => {
          try {
            const status = await checkRoom(roomCode);
            return [roomCode, { state: 'live', phase: status.phase, playerCount: status.playerCount }];
          } catch (err) {
            if (err instanceof ApiError && err.status === 404) {
              storage.markHostRoomEnded(roomCode);
              return [roomCode, { state: 'ended' }];
            }
            return [roomCode, { state: 'error' }];
          }
        })
      );
      if (cancelled) return;
      setRoomStatus((prev) => {
        const next = { ...prev };
        for (const [roomCode, status] of entries) next[roomCode] = status;
        for (const roomCode of Object.keys(next)) {
          if (!saved.includes(roomCode)) delete next[roomCode];
        }
        return next;
      });
    };
    if (saved.length > 0) {
      setRoomStatus((prev) => {
        const next = { ...prev };
        for (const roomCode of saved) {
          if (!storage.isHostRoomEnded(roomCode)) next[roomCode] = { state: 'checking' };
        }
        return next;
      });
      void refresh();
    }
    const timer = window.setInterval(() => {
      if (saved.length > 0) void refresh();
    }, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [saved]);

  const removeRoom = async (roomCode: string) => {
    setDeleting(roomCode);
    setError('');
    const moderatorSession = storage.getModeratorToken();
    if (moderatorSession) {
      const socket = createRoomSocket({ code: roomCode, moderatorSession });
      await new Promise<void>((resolve) => {
        if (socket.connected) {
          resolve();
          return;
        }
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        socket.once('connect', done);
        socket.once('connect_error', done);
        window.setTimeout(done, 4000);
      });
      try {
        if (socket.connected) await emitAck(socket, 'room.leave', {});
      } catch {
        // The room may already be gone; still clear the local entry.
      }
      socket.disconnect();
    }
    storage.clearHostRoom(roomCode);
    setSaved(storage.listHostCodes());
    setDeleting(null);
    setConfirmDelete(null);
  };

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await createRoom({ revealOnDeath, amuletOn });
      const roomCode = res.code ?? res.roomCode ?? '';
      storage.saveHostRoom(roomCode);
      setSaved(storage.listHostCodes());
      setCreated({ code: roomCode });
    } catch (err) {
      if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
        onForbidden?.();
        return;
      }
      setError(errorText(err, pick(lang, 'Could not create the room.', 'สร้างห้องไม่สำเร็จ')));
    } finally {
      setBusy(false);
    }
  };

  const focusSetup = () => {
    const setup = document.getElementById('session-setup');
    setup?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const firstControl = setup?.querySelector<HTMLElement>('input, button');
    firstControl?.focus({ preventScroll: true });
  };

  return (
    <main className="home-grid nightwatch-home">
      <section className="nw-hero" aria-labelledby="nw-hero-title">
        <div className="nw-hero-copy">
          <p className="eyebrow nw-eyebrow">{pick(lang, 'GAME MASTER CONSOLE', 'คอนโซลผู้ดำเนินเกม')}</p>
          <h1 id="nw-hero-title" className="hero-title">
            {lang === 'th' ? (
              'คุมจังหวะหมู่บ้านให้ต่อเนื่อง'
            ) : (
              <>
                <span className="hero-title-nowrap">Keep the village</span> in rhythm
              </>
            )}
          </h1>
          <p className="lede">
            {pick(
              lang,
              'Assign roles, cue night phases, and count votes without losing the story.',
              'กำหนดบทบาท เรียกช่วงกลางคืน และนับคะแนนโหวตโดยไม่เสียเนื้อเรื่อง'
            )}
          </p>
          <div className="nw-hero-actions">
            <button type="button" className="btn btn-primary btn-lg nw-start-cta" onClick={focusSetup}>
              {pick(lang, 'Start a session', 'เริ่มเซสชัน')}
              <Icon name="arrow-right" size={18} className="arrow" />
            </button>
            <span className="nw-hero-note">
              {pick(lang, 'One screen for the whole night.', 'จอเดียวคุมได้ทั้งคืน')}
            </span>
          </div>
        </div>

        <section className="nw-deck" aria-label={pick(lang, 'Tonight’s console modules', 'โมดูลคอนโซลของคืนนี้')}>
          <div className="nw-deck-head">
            <span className="nw-deck-title">{pick(lang, 'Tonight’s watch', 'กะคืนนี้')}</span>
          </div>
          <ol className="nw-modules">
            <li className="nw-module">
              <span className="nw-module-icon" aria-hidden="true">
                <Icon name="clock" size={18} />
              </span>
              <span className="nw-module-copy">
                <strong>{pick(lang, 'Night phase timer', 'ตัวจับเวลากลางคืน')}</strong>
                <span>
                  {pick(lang, '45-second wake windows keep every role moving.', 'ช่วงตื่น 45 วินาที ทำให้ทุกบทบาทเดินต่อได้')}
                </span>
              </span>
              <span className="nw-module-key">01</span>
            </li>
            <li className="nw-module">
              <span className="nw-module-icon" aria-hidden="true">
                <Icon name="eye" size={18} />
              </span>
              <span className="nw-module-copy">
                <strong>{pick(lang, 'Secret role handoff', 'ส่งบทบาทลับถึงมือ')}</strong>
                <span>
                  {pick(
                    lang,
                    'Cards stay face down until the owner taps the card.',
                    'การ์ดคว่ำไว้จนกว่าเจ้าของจะแตะการ์ด'
                  )}
                </span>
              </span>
              <span className="nw-module-key">02</span>
            </li>
            <li className="nw-module">
              <span className="nw-module-icon" aria-hidden="true">
                <Icon name="vote" size={18} />
              </span>
              <span className="nw-module-copy">
                <strong>{pick(lang, 'Vote ledger', 'สมุดโหวต')}</strong>
                <span>
                  {pick(
                    lang,
                    'Every nomination lands in one live count.',
                    'ทุกการเสนอชื่อรวมอยู่ในคะแนนสดชุดเดียว'
                  )}
                </span>
              </span>
              <span className="nw-module-key">03</span>
            </li>
          </ol>
        </section>
      </section>

      <div className="nw-workspace">
        <section id="session-setup" className="panel setup-card nw-setup" aria-label={pick(lang, 'Room setup', 'ตั้งค่าห้อง')}>
          {created ? (
            <div className="key-reveal nw-created" role="region" aria-label={pick(lang, 'Room created', 'สร้างห้องแล้ว')}>
              <div className="nw-card-head">
                <div>
                  <p className="section-label">{pick(lang, 'Room ready', 'ห้องพร้อมแล้ว')}</p>
                  <h2>{pick(lang, 'The village is open', 'หมู่บ้านเปิดแล้ว')}</h2>
                </div>
                <span className="nw-success-mark" aria-hidden="true">
                  <Icon name="check" size={18} />
                </span>
              </div>
              <p className="key-room-code">
                {pick(lang, 'Room code', 'รหัสห้อง')} <strong>{created.code}</strong>
              </p>
              <p className="small muted">
                {pick(
                  lang,
                  'Share the room code with players. Your unlocked moderator browser opens the console.',
                  'แชร์รหัสห้องให้ผู้เล่น แล้วเปิดคอนโซลจากเบราว์เซอร์ผู้ดำเนินเกมที่ปลดล็อกไว้'
                )}
              </p>
              <p className="small muted">
                {pick(lang, 'Waiting for players to join…', 'รอผู้เล่นเข้าห้อง…')}
              </p>
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                onClick={() => navigate(`/host/${created.code}`)}
              >
                {pick(lang, 'Open moderator console', 'เปิดคอนโซลผู้ดำเนินเกม')}
                <Icon name="arrow-right" size={18} className="arrow" />
              </button>
            </div>
          ) : (
            <>
              <div className="nw-card-head">
                <div>
                  <p className="section-label">{pick(lang, 'Room options', 'ตัวเลือกห้อง')}</p>
                  <h2>{pick(lang, 'Set up the next session', 'ตั้งค่าเซสชันถัดไป')}</h2>
                </div>
              </div>
              <label className="switch-row">
                <span className="switch-copy">
                  <span id="home-switch-reveal">{pick(lang, 'Reveal role on death', 'เปิดเผยบทบาทเมื่อตาย')}</span>
                  <small>
                    {pick(lang, "Show a dead player's role to everyone.", 'แสดงบทบาทของผู้เล่นที่เสียชีวิตให้ทุกคนเห็น')}
                  </small>
                </span>
                <span className="switch-control">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-labelledby="home-switch-reveal"
                    checked={revealOnDeath}
                    onChange={(e) => setReveal(e.target.checked)}
                  />
                  <span className="switch-ui" aria-hidden="true" />
                </span>
              </label>
              <label className="switch-row">
                <span className="switch-copy">
                  <span id="home-switch-amulet">{pick(lang, 'Amulet of Protection', 'เครื่องรางคุ้มครอง')}</span>
                  <small>
                    {pick(
                      lang,
                      'One villager gets a charm that blocks a night kill once, and can pass it on at night.',
                      'ชาวบ้าน 1 คนได้เครื่องรางกันการโจมตีกลางคืนได้ 1 ครั้ง และส่งต่อกลางคืนได้'
                    )}
                  </small>
                </span>
                <span className="switch-control">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-labelledby="home-switch-amulet"
                    checked={amuletOn}
                    onChange={(e) => setAmulet(e.target.checked)}
                  />
                  <span className="switch-ui" aria-hidden="true" />
                </span>
              </label>
              <button type="button" className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={create}>
                {busy ? pick(lang, 'Starting…', 'กำลังเริ่ม…') : pick(lang, 'Create room', 'สร้างห้อง')}
                {!busy && <Icon name="arrow-right" size={18} className="arrow" />}
              </button>
              {error && (
                <p className="error nw-error" role="alert">
                  <Icon name="close" size={16} />
                  <span>{error}</span>
                </p>
              )}
            </>
          )}
        </section>

        <aside className="home-aside nw-aside">
          <section className="panel rooms-panel nw-rooms">
            <div className="panel-head nw-card-head">
              <div>
                <p className="section-label">{pick(lang, 'Return to the table', 'กลับสู่โต๊ะ')}</p>
                <h2>{pick(lang, 'Your rooms', 'ห้องของคุณ')}</h2>
              </div>
              {saved.length > 0 && <span className="pill">{saved.length}</span>}
            </div>
            {saved.length === 0 ? (
              <div className="empty nw-empty">
                <MoonMark size={20} />
                <p>
                  {pick(
                    lang,
                    'No saved rooms on this device yet. Create a room and you can jump back in from here.',
                    'ยังไม่มีห้องที่บันทึกไว้ในเครื่องนี้ สร้างห้องแล้วกลับเข้าห้องจากที่นี่ได้เลย'
                  )}
                </p>
              </div>
            ) : (
              <ul className="room-list">
                {saved.map((roomCode) => {
                  const status =
                    roomStatus[roomCode] ??
                    (storage.isHostRoomEnded(roomCode)
                      ? { state: 'ended' as const }
                      : { state: 'checking' as const });
                  const meta =
                    status.state === 'live'
                      ? pick(
                          lang,
                          `${phaseWord(status.phase, lang)} · ${status.playerCount} ${status.playerCount === 1 ? 'player' : 'players'}`,
                          `${phaseWord(status.phase, lang)} · ${status.playerCount} ผู้เล่น`
                        )
                      : status.state === 'ended'
                        ? pick(lang, 'Room ended', 'ห้องสิ้นสุดแล้ว')
                        : status.state === 'error'
                          ? pick(lang, 'Could not check room', 'ตรวจสอบห้องไม่สำเร็จ')
                          : pick(lang, 'Checking room…', 'กำลังตรวจสอบห้อง…');
                  return (
                    <li key={roomCode} className="room-item">
                      <button type="button" className="room-row" onClick={() => navigate(`/host/${roomCode}`)}>
                        <span className="room-code">{roomCode}</span>
                        <span className={`room-meta room-status room-status-${status.state}`}>{meta}</span>
                        <Icon name="chevron-right" className="room-arrow" />
                      </button>
                      <button
                        type="button"
                        className={
                          confirmDelete === roomCode
                            ? 'btn btn-sm btn-danger room-delete'
                            : 'btn btn-sm btn-ghost btn-icon room-delete'
                        }
                        aria-label={
                          confirmDelete === roomCode
                            ? pick(lang, `Confirm delete room ${roomCode}`, `ยืนยันลบห้อง ${roomCode}`)
                            : pick(lang, `Delete room ${roomCode}`, `ลบห้อง ${roomCode}`)
                        }
                        disabled={deleting === roomCode}
                        onClick={() => {
                          if (confirmDelete === roomCode) void removeRoom(roomCode);
                          else setConfirmDelete(roomCode);
                        }}
                      >
                        {confirmDelete === roomCode ? (
                          pick(lang, 'Delete?', 'ลบ?')
                        ) : (
                          <Icon name="trash" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="small muted join-hint">
              {pick(lang, 'Players join at', 'ผู้เล่นเข้าที่')}
              <span className="url-chip">{window.location.origin}</span>
            </p>
          </section>
        </aside>
      </div>
    </main>
  );
}

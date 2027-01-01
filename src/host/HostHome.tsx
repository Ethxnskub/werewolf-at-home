import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError, checkRoom, closeRoom, createRoom, errorText, type GameSettings, type Language } from '../api';
import { useSecondTap } from '../hooks';
import { phaseWord, pick } from '../i18n';
import { storage } from '../storage';
import { Icon } from '../components/ui';
import { StatsButton } from '../components/StatsDialog';
import { RoomOptions } from './RoomOptions';

type SavedRoomStatus =
  | { state: 'checking' }
  | { state: 'live'; phase: string; playerCount: number }
  | { state: 'ended' }
  | { state: 'error' };

export function HostHome({ lang, onForbidden }: { lang: Language; onForbidden?: () => void }) {
  const navigate = useNavigate();
  const [options, setOptions] = useState<GameSettings>({ revealOnDeath: true, amuletOn: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<string[]>(() => storage.listHostCodes());
  const askDelete = useSecondTap<string>(5000);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [roomStatus, setRoomStatus] = useState<Record<string, SavedRoomStatus>>({});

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
    if (moderatorSession) await closeRoom({ code: roomCode, moderatorSession });
    storage.clearHostRoom(roomCode);
    setSaved(storage.listHostCodes());
    setDeleting(null);
  };

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const { code } = await createRoom(options);
      storage.saveHostRoom(code);
      setSaved(storage.listHostCodes());
      navigate(`/host/${code}`);
    } catch (err) {
      if (err instanceof ApiError && err.refused) {
        onForbidden?.();
        return;
      }
      setError(errorText(err, pick(lang, 'Could not create the room.', 'สร้างห้องไม่สำเร็จ')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="home-grid nightwatch-home">
      <section className="nw-hero" aria-labelledby="nw-hero-title">
        <div className="nw-hero-copy">
          <p className="eyebrow nw-eyebrow">{pick(lang, 'Game master console', 'คอนโซลผู้ดำเนินเกม')}</p>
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
          <div className="nw-hero-stats">
            <StatsButton auth={null} lang={lang} canDelete />
          </div>
        </div>

        <section className="panel setup-card nw-setup" aria-label={pick(lang, 'Room setup', 'ตั้งค่าห้อง')}>
          <div className="nw-card-head">
            <div>
              <h2>{pick(lang, 'New room', 'ห้องใหม่')}</h2>
              <p className="muted small">
                {pick(lang, 'You can change both options in the lobby.', 'เปลี่ยนทั้งสองตัวเลือกได้ในห้องรอ')}
              </p>
            </div>
          </div>
          <RoomOptions
            options={options}
            idPrefix="home-switch"
            lang={lang}
            onChange={(change) => setOptions((before) => ({ ...before, ...change }))}
          />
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
        </section>
      </section>

      {saved.length > 0 && (
        <section className="panel rooms-panel nw-rooms">
          <div className="panel-head nw-card-head">
            <h2>{pick(lang, 'Your rooms', 'ห้องของคุณ')}</h2>
            <span className="pill">{saved.length}</span>
          </div>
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
                      askDelete.armed === roomCode || deleting === roomCode
                        ? 'btn btn-sm btn-danger room-delete'
                        : 'btn btn-sm btn-ghost btn-icon room-delete'
                    }
                    aria-label={
                      askDelete.armed === roomCode || deleting === roomCode
                        ? pick(lang, `Confirm delete room ${roomCode}`, `ยืนยันลบห้อง ${roomCode}`)
                        : pick(lang, `Delete room ${roomCode}`, `ลบห้อง ${roomCode}`)
                    }
                    disabled={deleting === roomCode}
                    onClick={() => {
                      if (askDelete.press(roomCode)) void removeRoom(roomCode);
                    }}
                  >
                    {askDelete.armed === roomCode || deleting === roomCode ? (
                      pick(lang, 'Delete?', 'ลบ?')
                    ) : (
                      <Icon name="trash" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="small muted join-hint">
            {pick(lang, 'Players join at', 'ผู้เล่นเข้าที่')}
            <span className="url-chip">{window.location.origin}</span>
          </p>
        </section>
      )}
    </main>
  );
}

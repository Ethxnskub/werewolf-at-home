import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { RoomSummaryView } from '../../shared/views';
import { ApiError, closeRoom, createRoom, errorText, fetchRooms, type GameSettings, type Language } from '../api';
import { useLatest, useSecondTap } from '../hooks';
import { phaseWord, pick } from '../i18n';
import { storage } from '../storage';
import { Icon } from '../components/ui';
import { StatsButton } from '../components/StatsDialog';
import { NightCall } from './NightCall';

/** Where every room starts. Both can be changed in its lobby. */
const NEW_ROOM: GameSettings = { revealOnDeath: true, amuletOn: false };

const REFRESH_MS = 10_000;
/** Night 2 and day 2, but not the lobby, the cards or the end. */
const NUMBERED = new Set<RoomSummaryView['phase']>(['NIGHT', 'DAWN_REVIEW', 'DAY', 'VOTING']);

function statusText({ phase, round, playerCount, auto }: RoomSummaryView, lang: Language): string {
  return [
    `${phaseWord(phase, lang)}${NUMBERED.has(phase) ? ` ${round}` : ''}`,
    pick(lang, `${playerCount} ${playerCount === 1 ? 'player' : 'players'}`, `${playerCount} ผู้เล่น`),
    auto && pick(lang, 'automatic', 'อัตโนมัติ')
  ]
    .filter(Boolean)
    .join(' · ');
}

export function HostHome({ lang, onForbidden }: { lang: Language; onForbidden?: () => void }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Every room there is, whoever opened it. Null until the first answer. */
  const [rooms, setRooms] = useState<RoomSummaryView[] | null>(null);
  const askDelete = useSecondTap<string>(5000);
  const [deleting, setDeleting] = useState<string | null>(null);
  const refused = useLatest(onForbidden);
  const refresh = useCallback(
    () =>
      fetchRooms().then(setRooms, (problem: unknown) => {
        // The password was changed, or the session has ended.
        if (problem instanceof ApiError && problem.refused) refused.current?.();
      }),
    [refused]
  );
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const removeRoom = async (roomCode: string) => {
    setDeleting(roomCode);
    setError('');
    const moderatorSession = storage.getModeratorToken();
    if (moderatorSession) await closeRoom({ code: roomCode, moderatorSession });
    await refresh();
    setDeleting(null);
  };

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const { code } = await createRoom(NEW_ROOM);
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
    <main className="nightwatch-home">
      <section className="nw-hero" aria-labelledby="nw-hero-title">
        <img className="nw-hero-art" src="/generated/dusk-village.webp" alt="" aria-hidden="true" decoding="async" />
        <div className="nw-hero-copy">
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
            <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={create}>
              {busy ? pick(lang, 'Starting…', 'กำลังเริ่ม…') : pick(lang, 'Create room', 'สร้างห้อง')}
              {!busy && <Icon name="arrow-right" size={18} className="arrow" />}
            </button>
            <StatsButton auth={null} lang={lang} canDelete className="btn btn-lg" />
          </div>
          {error && (
            <p className="error nw-error" role="alert">
              <Icon name="close" size={16} />
              <span>{error}</span>
            </p>
          )}
        </div>
        <NightCall lang={lang} />
      </section>

      {rooms && rooms.length > 0 && (
        <section className="panel rooms-panel nw-rooms">
          <div className="panel-head nw-card-head">
            <h2>{pick(lang, 'Open rooms', 'ห้องที่เปิดอยู่')}</h2>
            <span className="pill">{rooms.length}</span>
          </div>
          <ul className="room-list">
            {rooms.map((room) => {
              const { code } = room;
              const asking = askDelete.armed === code || deleting === code;
              const running = room.phase !== 'LOBBY' && room.phase !== 'ENDED';
              return (
                <li key={code} className="room-item">
                  <button type="button" className="room-row" onClick={() => navigate(`/host/${code}`)}>
                    <span className="room-code">{code}</span>
                    <span className={`room-meta room-status-${running ? 'live' : 'idle'}`}>{statusText(room, lang)}</span>
                    <Icon name="chevron-right" className="room-arrow" />
                  </button>
                  <button
                    type="button"
                    className={asking ? 'btn btn-sm btn-danger room-delete' : 'btn btn-sm btn-ghost btn-icon room-delete'}
                    aria-label={asking ? pick(lang, `Confirm delete room ${code}`, `ยืนยันลบห้อง ${code}`) : pick(lang, `Delete room ${code}`, `ลบห้อง ${code}`)}
                    disabled={deleting === code}
                    onClick={() => {
                      if (askDelete.press(code)) void removeRoom(code);
                    }}
                  >
                    {asking ? running ? pick(lang, 'End this game?', 'จบเกมนี้?') : pick(lang, 'Delete?', 'ลบ?') : <Icon name="trash" />}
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

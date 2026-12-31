import { useEffect, useMemo, useRef, useState } from 'react';
import type { Language, ModeratorView } from '../api';
import { groupLogByRound, pick } from '../i18n';
import { MoonMark } from '../components/ui';
import { EventTimeline } from '../components/EventTimeline';

export function EventLog({
  view,
  lang,
  send,
  defaultOpen = false,
  shown = true
}: {
  view: ModeratorView;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<void>;
  defaultOpen?: boolean;
  /** False while another phone tab hides the log; it scrolls to the newest entry when it returns. */
  shown?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [confirmRestore, setConfirmRestore] = useState<number | null>(null);
  const log = view.log ?? [];
  const history = useMemo(() => view.history ?? [], [view.history]);
  const logRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  useEffect(() => {
    const el = logRef.current;
    if (el && followRef.current) el.scrollTop = el.scrollHeight;
  }, [open, shown, log.length]);
  const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? id;
  const groups = groupLogByRound(log);
  const roundStarts = useMemo(() => {
    const first = new Map<number, { seq: number; id: number }>();
    for (const entry of history) {
      if (entry.round <= 0) continue;
      const current = first.get(entry.round);
      if (!current || entry.seq < current.seq) first.set(entry.round, { seq: entry.seq, id: entry.id });
    }
    return [...first.entries()].sort((a, b) => a[0] - b[0]).map(([round, entry]) => [round, entry.id] as const);
  }, [history]);
  const restore = (snapshotId: number) => {
    if (confirmRestore === snapshotId) {
      setConfirmRestore(null);
      void send('history.restore', { snapshotId });
      return;
    }
    setConfirmRestore(snapshotId);
    window.setTimeout(() => setConfirmRestore((cur) => (cur === snapshotId ? null : cur)), 4000);
  };
  return (
    <section className="panel event-log" aria-label={pick(lang, 'Event log', 'บันทึกเหตุการณ์')}>
      <div className="panel-head">
        <h3>{pick(lang, 'Event log', 'บันทึกเหตุการณ์')}</h3>
        <div className="row">
          <span className="pill">{log.length}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? pick(lang, 'Hide', 'ซ่อน') : pick(lang, 'Show', 'แสดง')}
          </button>
        </div>
      </div>
      {!open ? null : (
        <div className="history-controls">
          {roundStarts.length > 0 && (
            <div className="history-row">
              <span className="small muted">{pick(lang, 'Jump back to the start of a round', 'ย้อนกลับไปจุดเริ่มต้นของรอบ')}:</span>
              {roundStarts.map(([round, snapshotId]) => (
                <button
                  key={round}
                  type="button"
                  className={`btn btn-sm ${confirmRestore === snapshotId ? 'btn-danger' : ''}`}
                  onClick={() => restore(snapshotId)}
                >
                  {confirmRestore === snapshotId
                    ? pick(lang, 'Confirm restore', 'ยืนยันย้อนกลับ')
                    : pick(lang, `Round ${round}`, `รอบที่ ${round}`)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {!open ? null : log.length === 0 ? (
        <div className="empty">
          <MoonMark size={20} />
          <p>{pick(lang, 'No events yet. Room actions will appear here as the game unfolds.', 'ยังไม่มีเหตุการณ์ การกระทำในห้องจะแสดงที่นี่ระหว่างเกม')}</p>
        </div>
      ) : (
        <div
          ref={logRef}
          className="game-log"
          tabIndex={0}
          onScroll={(event) => {
            const el = event.currentTarget;
            followRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          }}
          aria-label={pick(lang, 'Scrollable event history by round', 'ประวัติเหตุการณ์เลื่อนได้ แบ่งตามรอบ')}
        >
          <EventTimeline
            groups={groups}
            lang={lang}
            nameOf={nameOf}
            groupTitle={(round) => (round === 0 ? pick(lang, 'Setup', 'ตั้งค่า') : pick(lang, `Round ${round}`, `รอบที่ ${round}`))}
            timeLabel={(at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          />
        </div>
      )}
    </section>
  );
}

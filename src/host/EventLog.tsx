import { useEffect, useMemo, useRef, useState } from 'react';
import type { Language, ModeratorView } from '../api';
import { everyoneIn, groupLogByRound } from '../gameLog';
import { useSecondTap } from '../hooks';
import { pick } from '../i18n';
import { fullNameFinder } from '../players';
import type { Send } from '../room/useSend';
import { MoonMark } from '../components/ui';
import { EventTimeline } from '../components/EventTimeline';
import { Panel } from './Panel';

export function EventLog({
  view,
  lang,
  send,
  defaultOpen = false,
  shown = true,
  id
}: {
  view: ModeratorView;
  lang: Language;
  send: Send;
  defaultOpen?: boolean;
  /** False while another phone tab hides the log; it scrolls to the newest entry when it returns. */
  shown?: boolean;
  id?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const { armed, press } = useSecondTap<number>(4000);
  const { log, history } = view;
  const logRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  useEffect(() => {
    const el = logRef.current;
    if (el && followRef.current) el.scrollTop = el.scrollHeight;
  }, [open, shown, log.length]);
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
    if (press(snapshotId)) void send('history.restore', { snapshotId });
  };
  return (
    <Panel
      id={id}
      className="event-log"
      aria-label={pick(lang, 'Event log', 'บันทึกเหตุการณ์')}
      title={pick(lang, 'Event log', 'บันทึกเหตุการณ์')}
      badge={
        <div className="row">
          <span className="pill">{log.length}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOpen(!open)} aria-expanded={open}>
            {open ? pick(lang, 'Hide', 'ซ่อน') : pick(lang, 'Show', 'แสดง')}
          </button>
        </div>
      }
    >
      {!open ? null : (
        <div className="history-controls">
          {roundStarts.length > 0 && (
            <div className="history-row">
              <span className="small muted">{pick(lang, 'Jump back to the start of a round', 'ย้อนกลับไปจุดเริ่มต้นของรอบ')}:</span>
              {roundStarts.map(([round, snapshotId]) => (
                <button
                  key={round}
                  type="button"
                  className={`btn btn-sm ${armed === snapshotId ? 'btn-danger' : ''}`}
                  onClick={() => restore(snapshotId)}
                >
                  {armed === snapshotId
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
            groups={groupLogByRound(log)}
            lang={lang}
            nameOf={fullNameFinder(everyoneIn(log, view.players))}
            groupTitle={(round) => (round === 0 ? pick(lang, 'Setup', 'ตั้งค่า') : pick(lang, `Round ${round}`, `รอบที่ ${round}`))}
            timeLabel={(at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          />
        </div>
      )}
    </Panel>
  );
}

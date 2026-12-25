import { useMemo, useState } from 'react';
import type { Language, ModeratorView } from '../api';
import { groupLogByRound, logEntryText, pick } from '../i18n';
import { MoonMark } from '../components/ui';

export function EventLog({
  view,
  lang,
  send
}: {
  view: ModeratorView;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState<number | null>(null);
  const log = view.log ?? [];
  const history = useMemo(() => view.history ?? [], [view.history]);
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
        <div className="game-log" tabIndex={0} aria-label={pick(lang, 'Scrollable event history by round', 'ประวัติเหตุการณ์เลื่อนได้ แบ่งตามรอบ')}>
          {groups.map((group) => (
            <div key={group.round} className="log-group">
              <p className="log-group-title">
                {group.round === 0 ? pick(lang, 'Setup', 'ตั้งค่า') : pick(lang, `Round ${group.round}`, `รอบที่ ${group.round}`)}
              </p>
              <ol className="log-group-list">
                {group.entries.map((entry) => (
                  <li key={entry.id} className="log-line">
                    <span className="log-time">{new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    <span>{logEntryText(entry, nameOf, lang)}</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

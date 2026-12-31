import { useEffect, useId, useState, type DragEvent, type ReactNode } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { Icon } from './ui';

// Ported from 21st.dev "Agent Roster" by @vamsiy78 (MIT).
// Status-count filters over a card grid; cards keep the host's seat controls
// (drag handle, move up/down, kick) instead of being toggle buttons.

export type RosterStatus = 'ready' | 'online' | 'offline';

export type RosterPlayer = {
  id: string;
  name: string;
  seatNo: number;
  status: RosterStatus;
  detail?: string;
};

const STATUS_ORDER: RosterStatus[] = ['ready', 'online', 'offline'];

const STATUS_META: Record<RosterStatus, { icon: 'check' | 'clock' | null; label: [string, string] }> = {
  ready: { icon: 'check', label: ['Ready', 'พร้อม'] },
  online: { icon: null, label: ['Online', 'ออนไลน์'] },
  offline: { icon: 'clock', label: ['Offline', 'ออฟไลน์'] }
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  return parts
    .map((part) => Array.from(part)[0] ?? '')
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

type PlayerRosterProps = {
  players: RosterPlayer[];
  lang: Language;
  dragId: string | null;
  onDragStart: (id: string) => void;
  onDragEnd: () => void;
  onDropOn: (index: number) => void;
  renderActions?: (player: RosterPlayer, index: number) => ReactNode;
};

export function PlayerRoster({
  players,
  lang,
  dragId,
  onDragStart,
  onDragEnd,
  onDropOn,
  renderActions
}: PlayerRosterProps) {
  const uid = useId();
  const [filter, setFilter] = useState<RosterStatus | 'all'>('all');
  const indexed = players.map((player, index) => ({ player, index }));
  const count = (status: RosterStatus) => players.filter((player) => player.status === status).length;

  useEffect(() => {
    if (filter !== 'all' && !players.some((player) => player.status === filter)) setFilter('all');
  }, [filter, players]);

  const shown = filter === 'all' ? indexed : indexed.filter(({ player }) => player.status === filter);
  const statusLabel = (status: RosterStatus) => pick(lang, STATUS_META[status].label[0], STATUS_META[status].label[1]);

  const onDragOver = (event: DragEvent<HTMLLIElement>) => {
    if (!dragId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  };

  return (
    <section className="nw-roster" aria-labelledby={`${uid}-title`}>
      <div className="nw-roster-head-row">
        <h3 id={`${uid}-title`} className="nw-roster-title">
          {pick(lang, 'Seating order', 'ลำดับที่นั่ง')}
        </h3>
        <div
          role="group"
          aria-label={pick(lang, 'Filter players by status', 'กรองผู้เล่นตามสถานะ')}
          className="nw-roster-filters"
        >
          {(['all', ...STATUS_ORDER] as const).map((key) => {
            const n = key === 'all' ? players.length : count(key);
            if (key !== 'all' && n === 0) return null;
            return (
              <button
                key={key}
                type="button"
                className="nw-roster-chip"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {key === 'all' ? pick(lang, 'All', 'ทั้งหมด') : statusLabel(key)}
                <span className="nw-roster-count">{n}</span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {pick(lang, `${shown.length} of ${players.length} players shown`, `แสดง ${shown.length} จาก ${players.length} ผู้เล่น`)}
      </p>

      {shown.length === 0 ? (
        <div className="nw-roster-empty">
          <p>{pick(lang, 'No players in this view yet.', 'ยังไม่มีผู้เล่นในมุมมองนี้')}</p>
          <button type="button" className="btn btn-sm" onClick={() => setFilter('all')}>
            {pick(lang, 'Show all players', 'แสดงผู้เล่นทั้งหมด')}
          </button>
        </div>
      ) : (
        <ul className="nw-roster-grid">
          {shown.map(({ player, index }) => {
            const meta = STATUS_META[player.status];
            const isDragging = dragId === player.id;
            return (
              <li
                key={player.id}
                className="nw-roster-item"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', player.id);
                  onDragStart(player.id);
                }}
                onDragEnd={onDragEnd}
                onDragOver={onDragOver}
                onDrop={(event) => {
                  event.preventDefault();
                  onDropOn(index);
                }}
              >
                <article className="nw-roster-card" data-status={player.status} data-dragging={isDragging || undefined}>
                  <div className="nw-roster-head">
                    <span className="nw-roster-avatar" aria-hidden="true">
                      {initials(player.name)}
                    </span>
                    <span className="nw-roster-ident">
                      <span className="nw-roster-name">{player.name}</span>
                      <span className="nw-roster-seat">
                        {pick(lang, `Seat ${player.seatNo}`, `ที่นั่ง ${player.seatNo}`)}
                      </span>
                    </span>
                    <span className="nw-roster-status" data-status={player.status}>
                      {meta.icon ? (
                        <Icon name={meta.icon} size={14} />
                      ) : (
                        <span className="nw-roster-dot" aria-hidden="true" />
                      )}
                      {statusLabel(player.status)}
                    </span>
                  </div>
                  {player.detail ? <p className="nw-roster-detail">{player.detail}</p> : null}
                  <div className="nw-roster-foot">
                    {renderActions ? (
                      <div className="nw-roster-actions">{renderActions(player, index)}</div>
                    ) : (
                      <span />
                    )}
                    <span className="nw-roster-drag" aria-hidden="true" title={pick(lang, 'Drag to reorder seats', 'ลากเพื่อจัดลำดับที่นั่ง')}>
                      <Icon name="grip" size={16} />
                    </span>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

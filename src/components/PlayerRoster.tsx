import { useEffect, useId, useState, type ReactNode } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { Avatar } from './Avatar';
import { FilterChips } from './FilterChips';
import { Icon } from './ui';
import { TalkRing } from '../voice/speaking';
import { PlayerName } from './PlayerName';
import { useReorder } from './useReorder';

// Ported from 21st.dev "Agent Roster" by @vamsiy78 (MIT).
// Status-count filters over a card grid; cards keep the host's seat controls
// (drag handle, move up/down, kick) instead of being toggle buttons. The handle
// follows a finger as well as a mouse. A tap on it brings out the arrows on a phone,
// where there is no room for them next to a name.

export type RosterStatus = 'ready' | 'online' | 'offline';

export type RosterPlayer = {
  id: string;
  name: string;
  username?: string | null;
  seatNo: number;
  avatar?: string | null;
  status: RosterStatus;
  detail?: ReactNode;
};

const STATUS_ORDER: RosterStatus[] = ['ready', 'online', 'offline'];

const STATUS_META: Record<RosterStatus, { icon: 'check' | 'clock' | null; label: [string, string] }> = {
  ready: { icon: 'check', label: ['Ready', 'พร้อม'] },
  online: { icon: null, label: ['Online', 'ออนไลน์'] },
  offline: { icon: 'clock', label: ['Offline', 'ออฟไลน์'] }
};

type PlayerRosterProps = {
  players: RosterPlayer[];
  lang: Language;
  /** Takes someone out of their seat and puts them in another. */
  onMove: (from: number, to: number) => void;
  renderActions?: (player: RosterPlayer, index: number) => ReactNode;
};

export function PlayerRoster({
  players,
  lang,
  onMove,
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

  const [picked, setPicked] = useState<string | null>(null);
  const [moved, setMoved] = useState('');
  const move = (from: number, to: number) => {
    const [who, where] = [shown[from]!, shown[to]!];
    setMoved(pick(lang, `${who.player.name}, seat ${where.index + 1} of ${players.length}`, `${who.player.name} ที่นั่ง ${where.index + 1} จาก ${players.length}`));
    onMove(who.index, where.index);
  };
  const { listRef, dragging, handleProps } = useReorder(
    shown.map(({ player }) => player.id),
    move,
    (id) => setPicked((before) => (before === id ? null : id))
  );

  return (
    <section className="nw-roster" aria-labelledby={`${uid}-title`}>
      <div className="nw-roster-head-row">
        <h3 id={`${uid}-title`} className="nw-roster-title">
          {pick(lang, 'Seating order', 'ลำดับที่นั่ง')}
        </h3>
        <FilterChips
          label={pick(lang, 'Filter players by status', 'กรองผู้เล่นตามสถานะ')}
          value={filter}
          onChange={setFilter}
          chips={[
            { value: 'all' as const, label: pick(lang, 'All', 'ทั้งหมด'), count: players.length },
            ...STATUS_ORDER.map((status) => ({ value: status, label: statusLabel(status), count: count(status) })).filter(
              (chip) => chip.count > 0
            )
          ]}
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {pick(lang, `${shown.length} of ${players.length} players shown`, `แสดง ${shown.length} จาก ${players.length} ผู้เล่น`)}
      </p>
      <p className="sr-only" role="status">
        {moved}
      </p>

      {shown.length === 0 ? (
        <div className="nw-roster-empty">
          <p>{pick(lang, 'No players in this view yet.', 'ยังไม่มีผู้เล่นในมุมมองนี้')}</p>
          <button type="button" className="btn btn-sm" onClick={() => setFilter('all')}>
            {pick(lang, 'Show all players', 'แสดงผู้เล่นทั้งหมด')}
          </button>
        </div>
      ) : (
        <ul className="nw-roster-grid" ref={listRef} data-dragging={dragging ? true : undefined}>
          {shown.map(({ player, index }) => {
            const meta = STATUS_META[player.status];
            return (
              <li key={player.id} className="nw-roster-item" data-dragging={dragging === player.id || undefined}>
                <article className="nw-roster-card" data-status={player.status} data-picked={picked === player.id || undefined}>
                  <TalkRing id={player.id} />
                  <div className="nw-roster-head">
                    <Avatar className="nw-roster-avatar" name={player.name} avatar={player.avatar} />
                    <span className="nw-roster-ident">
                      <span className="nw-roster-name"><PlayerName {...player} /></span>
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
                    <button
                      type="button"
                      className="nw-roster-drag"
                      aria-label={pick(lang, `Move ${player.name}. Drag, or use the arrow keys`, `ย้าย ${player.name} ลาก หรือใช้ปุ่มลูกศร`)}
                      title={pick(lang, 'Drag to reorder seats', 'ลากเพื่อจัดลำดับที่นั่ง')}
                      aria-expanded={picked === player.id}
                      {...handleProps(player.id)}
                    >
                      <Icon name="grip" size={18} />
                    </button>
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

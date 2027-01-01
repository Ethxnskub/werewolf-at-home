import { useMemo, useState } from 'react';
import { type Language, type ModeratorView } from '../api';
import { pick } from '../i18n';
import { Icon, MoonMark, QrCode } from '../components/ui';
import { PlayerRoster, type RosterPlayer } from '../components/PlayerRoster';
import { copyText } from '../clipboard';
import { TabBar } from '../components/TabBar';
import { joinUrlFor, kickNotice } from './helpers';
import { LastSeen } from './LastSeen';
import { ReconnectRequests } from './ReconnectRequests';
import { TimerSettings } from './TimerSettings';
import { RoleSetup } from './RoleSetup';

export function LobbyPanel({
  view,
  lang,
  send,
  onInvite
}: {
  view: ModeratorView;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<void>;
  onInvite: () => void;
}) {
  const players = useMemo(() => [...view.players].sort((a, b) => a.seatNo - b.seatNo), [view.players]);
  const playerCount = players.length;
  const joinUrl = joinUrlFor(view.roomCode);
  const [tab, setTab] = useState<'players' | 'roles' | 'settings'>('players');
  const [missingRoles, setMissingRoles] = useState(0);
  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    if (!(await copyText(joinUrl))) {
      // The dialog shows the link as text, so it can be copied by hand.
      onInvite();
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };
  const [confirmKick, setConfirmKick] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const move = (index: number, delta: number) => {
    const ids = players.map((p) => p.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void send('lobby.reorder', { playerIds: ids });
  };

  const dropOn = (targetIndex: number) => {
    if (!dragId) return;
    const ids = players.map((p) => p.id);
    const from = ids.indexOf(dragId);
    setDragId(null);
    if (from < 0 || from === targetIndex) return;
    ids.splice(from, 1);
    ids.splice(targetIndex, 0, dragId);
    void send('lobby.reorder', { playerIds: ids });
  };

  const askKick = (playerId: string) => {
    if (confirmKick === playerId) {
      setConfirmKick(null);
      void send('player.kick', { playerId });
      return;
    }
    setConfirmKick(playerId);
    window.setTimeout(() => setConfirmKick((cur) => (cur === playerId ? null : cur)), 3000);
  };

  return (
    <>
      <div className="host-grid host-grid-lobby" data-tab={tab}>
        <div className="col">
          <section className="panel">
            <div className="panel-head">
              <h2>{pick(lang, 'Players', 'ผู้เล่น')}</h2>
              <span className={`pill ${playerCount >= 5 ? 'pill-ok' : 'pill-warn'}`}>
                {playerCount} {pick(lang, 'players', 'ผู้เล่น')}
              </span>
            </div>
            <div className="join-strip nw-join-strip">
              <div className="nw-join-copy">
                <span className="section-label">{pick(lang, 'Players join here', 'ผู้เล่นเข้าที่นี่')}</span>
                <strong>{view.roomCode}</strong>
                <span className="small muted">
                  {pick(lang, 'Opening the link fills in the room code for them.', 'เปิดลิงก์แล้วรหัสห้องจะถูกกรอกให้อัตโนมัติ')}
                </span>
              </div>
              <div className="nw-join-actions">
                <code className="url-chip nw-join-link" title={joinUrl}>{joinUrl}</code>
                <div className="nw-join-buttons">
                  <button type="button" className="btn btn-sm btn-primary" aria-haspopup="dialog" onClick={onInvite}>
                    <Icon name="qr" size={14} />
                    {pick(lang, 'Show invite', 'แสดงคำเชิญ')}
                  </button>
                  <button type="button" className="btn btn-sm" aria-live="polite" onClick={() => void copyLink()}>
                    <Icon name={copied ? 'check' : 'link'} size={14} />
                    {copied ? pick(lang, 'Link copied', 'คัดลอกลิงก์แล้ว') : pick(lang, 'Copy link', 'คัดลอกลิงก์')}
                  </button>
                </div>
              </div>
              <button
                type="button"
                className="nw-join-qr"
                aria-label={pick(lang, 'Enlarge the QR code', 'ขยายคิวอาร์โค้ด')}
                aria-haspopup="dialog"
                onClick={onInvite}
              >
                <QrCode
                  value={joinUrl}
                  label={pick(lang, `QR code to join room ${view.roomCode}`, `คิวอาร์โค้ดเข้าห้อง ${view.roomCode}`)}
                />
              </button>
            </div>
            {(view.spectators ?? []).length > 0 && (
              <p className="small muted">
                {pick(lang, 'Watching', 'ผู้ชม')}: {(view.spectators ?? []).map((s) => s.name).join(', ')}
              </p>
            )}
            {players.length === 0 ? (
              <div className="empty">
                <MoonMark size={20} />
                <p>
                  {pick(lang, 'Waiting for players to join', 'รอผู้เล่นเข้าห้อง')}
                  <span className="wait-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                </p>
              </div>
            ) : (
              <PlayerRoster
                lang={lang}
                players={players.map<RosterPlayer>((p) => ({
                  id: p.id,
                  name: p.name,
                  seatNo: p.seatNo,
                  avatar: p.avatar,
                  status: p.ready ? 'ready' : p.connected ? 'online' : 'offline',
                  detail: p.ready
                    ? pick(lang, 'Card revealed and ready to start', 'เปิดการ์ดแล้ว พร้อมเริ่ม')
                    : !p.connected && p.lastSeenAt
                      ? <LastSeen at={p.lastSeenAt} lang={lang} />
                      : undefined
                }))}
                dragId={dragId}
                onDragStart={setDragId}
                onDragEnd={() => setDragId(null)}
                onDropOn={dropOn}
                renderActions={(p, index) => (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost btn-icon"
                      aria-label={pick(lang, 'Move up', 'เลื่อนขึ้น')}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <Icon name="chevron-up" size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost btn-icon"
                      aria-label={pick(lang, 'Move down', 'เลื่อนลง')}
                      disabled={index === players.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <Icon name="chevron-down" size={14} />
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm btn-icon kick-btn ${confirmKick === p.id ? 'btn-danger kick-confirm' : 'btn-ghost'}`}
                      aria-label={kickNotice(lang, confirmKick === p.id, p.name)}
                      title={confirmKick === p.id ? pick(lang, 'Click again to kick', 'คลิกอีกครั้งเพื่อเตะ') : pick(lang, 'Kick player', 'เตะผู้เล่น')}
                      onClick={() => askKick(p.id)}
                    >
                      {confirmKick === p.id ? pick(lang, 'Kick?', 'เตะ?') : <Icon name="kick" size={14} />}
                    </button>
                  </>
                )}
              />
            )}
          </section>

          <ReconnectRequests requests={view.reconnectRequests} lang={lang} send={send} />

          <section className="panel room-settings">
            <div className="panel-head">
              <h2>{pick(lang, 'Room settings', 'ตั้งค่าห้อง')}</h2>
            </div>
            <div className="settings-group">
              <label className="switch-row">
                <span className="switch-copy">
                  <span id="lobby-switch-reveal">{pick(lang, 'Reveal role on death', 'เปิดเผยบทบาทเมื่อตาย')}</span>
                  <small>
                    {pick(lang, "Show a dead player's role to everyone.", 'แสดงบทบาทของผู้เล่นที่เสียชีวิตให้ทุกคนเห็น')}
                  </small>
                </span>
                <span className="switch-control">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-labelledby="lobby-switch-reveal"
                    checked={view.settings.revealOnDeath}
                    onChange={(e) => send('settings.update', { revealOnDeath: e.target.checked })}
                  />
                  <span className="switch-ui" aria-hidden="true" />
                </span>
              </label>
              <label className="switch-row">
                <span className="switch-copy">
                  <span id="lobby-switch-amulet">{pick(lang, 'Amulet of Protection', 'เครื่องรางคุ้มครอง')}</span>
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
                    aria-labelledby="lobby-switch-amulet"
                    checked={view.settings.amuletOn}
                    onChange={(e) => send('settings.update', { amuletOn: e.target.checked })}
                  />
                  <span className="switch-ui" aria-hidden="true" />
                </span>
              </label>
            </div>
            <div className="settings-section">
              <span className="settings-label" aria-hidden="true">
                {pick(lang, 'Timers', 'ตัวจับเวลา')}
              </span>
              <TimerSettings settings={view.settings} lang={lang} send={send} />
            </div>
          </section>
        </div>

        <RoleSetup view={view} lang={lang} send={send} onMissing={setMissingRoles} />
      </div>
      <TabBar
        label={pick(lang, 'Lobby sections', 'ส่วนของห้องรอ')}
        value={tab}
        onChange={setTab}
        items={[
          {
            value: 'players',
            label: pick(lang, 'Players', 'ผู้เล่น'),
            icon: 'users',
            badge: view.reconnectRequests.length,
            badgeLabel: pick(lang, 'waiting to come back', 'รอกลับเข้าห้อง')
          },
          {
            value: 'roles',
            label: pick(lang, 'Roles', 'บทบาท'),
            icon: 'cards',
            badge: playerCount >= 5 ? Math.max(0, missingRoles) : 0,
            badgeLabel: pick(lang, 'still to pick', 'ที่ต้องเลือกอีก')
          },
          { value: 'settings', label: pick(lang, 'Settings', 'ตั้งค่า'), icon: 'sliders' }
        ]}
      />
    </>
  );
}

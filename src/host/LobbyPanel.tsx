import { useEffect, useMemo, useState } from 'react';
import { MODERATOR_ID } from '../../shared/constants';
import type { Language, ModeratorView } from '../api';
import { ChatPanel } from '../components/Chat';
import { pick } from '../i18n';
import { Icon, MoonMark, QrCode } from '../components/ui';
import { PlayerName } from '../components/PlayerName';
import { PlayerRoster, type RosterPlayer } from '../components/PlayerRoster';
import { copyText } from '../clipboard';
import { useSecondTap } from '../hooks';
import { bySeat } from '../players';
import type { Send } from '../room/useSend';
import { TabBar } from '../components/TabBar';
import { joinUrlFor, kickNotice, shareUrlFor } from './helpers';
import { LastSeen } from './LastSeen';
import { Panel } from './Panel';
import { ReconnectRequests } from './ReconnectRequests';
import { TimerSettings } from './TimerSettings';
import { RoleSetup } from './RoleSetup';
import { RoomOptions } from './RoomOptions';

export function LobbyPanel({
  view,
  lang,
  send,
  onInvite
}: {
  view: ModeratorView;
  lang: Language;
  send: Send;
  onInvite: () => void;
}) {
  /** The order someone was just dragged into, until the room has it as well. */
  const [dropped, setDropped] = useState<string[] | null>(null);
  const seated = useMemo(() => bySeat(view.players), [view.players]);
  const players = useMemo(() => {
    const found = dropped?.map((id, index) => ({ ...seated.find((p) => p.id === id)!, seatNo: index + 1 }));
    return found?.length === seated.length && found.every(({ id }) => id) ? found : seated;
  }, [seated, dropped]);
  useEffect(() => {
    if (!dropped) return;
    if (seated.map(({ id }) => id).join() === dropped.join()) {
      setDropped(null);
      return;
    }
    const giveUp = window.setTimeout(() => setDropped(null), 5000);
    return () => window.clearTimeout(giveUp);
  }, [seated, dropped]);
  const playerCount = players.length;
  const watchers = view.spectators.filter(({ connected }) => connected);
  const joinUrl = joinUrlFor(view.roomCode);
  const [tab, setTab] = useState<'players' | 'roles' | 'settings'>('players');
  const [missingRoles, setMissingRoles] = useState(0);
  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    if (!(await copyText(shareUrlFor(view.roomCode)))) {
      // The dialog shows the link as text, so it can be copied by hand.
      onInvite();
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2200);
  };
  const kick = useSecondTap<string>(3000);

  /** Takes someone out of their seat and puts them in another. Everyone in between moves up. */
  const seatAt = (from: number, to: number) => {
    const ids = players.map((p) => p.id);
    if (from === to || !(from in ids) || !(to in ids)) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    setDropped(ids);
    void send('lobby.reorder', { playerIds: ids }).then((done) => done || setDropped(null));
  };

  const askKick = (playerId: string) => {
    if (kick.press(playerId)) void send('player.kick', { playerId });
  };

  return (
    <>
      <div className="host-grid host-grid-lobby" data-tab={tab}>
        <div className="col">
          <Panel
            title={pick(lang, 'Players', 'ผู้เล่น')}
            badge={
              <span className={`pill ${playerCount >= 5 ? 'pill-ok' : ''}`}>
                {playerCount} {pick(lang, playerCount === 1 ? 'player' : 'players', 'ผู้เล่น')}
              </span>
            }
          >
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
                  value={shareUrlFor(view.roomCode)}
                  label={pick(lang, `QR code to join room ${view.roomCode}`, `คิวอาร์โค้ดเข้าห้อง ${view.roomCode}`)}
                />
              </button>
            </div>
            {watchers.length > 0 && (
              <div className="lobby-watchers">
                <span className="section-label">{pick(lang, 'Watching the last game', 'ผู้ชมจากเกมที่แล้ว')}</span>
                <ul className="list">
                  {watchers.map(({ id, name, username }) => (
                    <li key={id} className="list-item one-line">
                      <span className="grow name" title={name}><PlayerName name={name} username={username} /></span>
                      <button type="button" className="btn btn-sm" onClick={() => void send('spectator.seat', { spectatorId: id })}>
                        <Icon name="plus" size={14} />
                        {pick(lang, 'Give a seat', 'ให้ที่นั่ง')}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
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
                  username: p.username,
                  seatNo: p.seatNo,
                  avatar: p.avatar,
                  status: p.ready ? 'ready' : p.connected ? 'online' : 'offline',
                  detail: p.ready
                    ? pick(lang, 'Card revealed and ready to start', 'เปิดการ์ดแล้ว พร้อมเริ่ม')
                    : !p.connected && p.lastSeenAt
                      ? <LastSeen at={p.lastSeenAt} lang={lang} />
                      : undefined
                }))}
                onMove={seatAt}
                renderActions={(p, index) => (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost btn-icon seat-arrow"
                      aria-label={pick(lang, 'Move up', 'เลื่อนขึ้น')}
                      disabled={index === 0}
                      onClick={() => seatAt(index, index - 1)}
                    >
                      <Icon name="chevron-up" size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost btn-icon seat-arrow"
                      aria-label={pick(lang, 'Move down', 'เลื่อนลง')}
                      disabled={index === players.length - 1}
                      onClick={() => seatAt(index, index + 1)}
                    >
                      <Icon name="chevron-down" size={14} />
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm btn-icon kick-btn ${kick.armed === p.id ? 'btn-danger kick-confirm' : 'btn-ghost'}`}
                      aria-label={kickNotice(lang, kick.armed === p.id, p.name)}
                      title={kick.armed === p.id ? pick(lang, 'Click again to kick', 'คลิกอีกครั้งเพื่อเตะ') : pick(lang, 'Kick player', 'เตะผู้เล่น')}
                      onClick={() => askKick(p.id)}
                    >
                      {kick.armed === p.id ? pick(lang, 'Kick?', 'เตะ?') : <Icon name="kick" size={14} />}
                    </button>
                  </>
                )}
              />
            )}
          </Panel>

          <ReconnectRequests requests={view.reconnectRequests} lang={lang} send={send} />

          <Panel className="room-settings" title={pick(lang, 'Room settings', 'ตั้งค่าห้อง')}>
            <RoomOptions
              options={view.settings}
              idPrefix="lobby-switch"
              lang={lang}
              onChange={(change) => void send('settings.update', change)}
            />
            <div className="settings-section">
              <span className="settings-label" aria-hidden="true">
                {pick(lang, 'Timers', 'ตัวจับเวลา')}
              </span>
              <TimerSettings settings={view.settings} lang={lang} send={send} />
            </div>
          </Panel>
        </div>

        <RoleSetup view={view} lang={lang} send={send} onMissing={setMissingRoles} />
        <ChatPanel chat={view.chat} lang={lang} youId={MODERATOR_ID} send={send} shown={tab === 'players'} className="panel" />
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

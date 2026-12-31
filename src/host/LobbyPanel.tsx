import { useMemo, useState } from 'react';
import { type Language, type ModeratorView } from '../api';
import { pick } from '../i18n';
import { Icon, MoonMark, QrCode } from '../components/ui';
import { PlayerRoster, type RosterPlayer } from '../components/PlayerRoster';
import { copyText } from '../clipboard';
import { toast } from '../components/Toast';
import { kickNotice, lastSeenText } from './helpers';
import { KickConfirm } from './KickConfirm';
import { ReconnectRequests } from './ReconnectRequests';
import { TimerSettings } from './TimerSettings';
import { RoleSetup } from './RoleSetup';

export function LobbyPanel({
  view,
  lang,
  send
}: {
  view: ModeratorView;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<void>;
}) {
  const players = useMemo(() => [...view.players].sort((a, b) => a.seatNo - b.seatNo), [view.players]);
  const playerCount = players.length;
  const joinUrl = `${window.location.origin}/?code=${view.roomCode}`;
  const [copied, setCopied] = useState<'link' | 'code' | null>(null);
  const copy = async (text: string, key: 'link' | 'code') => {
    const ok = await copyText(text);
    if (!ok) {
      toast.error(pick(lang, 'Could not copy', 'คัดลอกไม่สำเร็จ'), {
        key: 'lobby-copy',
        duration: 4500,
        description: pick(
          lang,
          'Your browser blocked clipboard access. Select the text and copy it by hand.',
          'เบราว์เซอร์บล็อกการเข้าถึงคลิปบอร์ด เลือกข้อความแล้วคัดลอกด้วยตัวเอง'
        )
      });
      return;
    }
    setCopied(key);
    toast.success(
      key === 'link'
        ? pick(lang, 'Join link copied', 'คัดลอกลิงก์เข้าร่วมแล้ว')
        : pick(lang, 'Room code copied', 'คัดลอกรหัสห้องแล้ว'),
      {
        key: 'lobby-copy',
        duration: 3200,
        description:
          key === 'link'
            ? pick(
                lang,
                'Players who open it land on the join screen with the code filled in.',
                'ผู้เล่นที่เปิดลิงก์จะเข้าหน้าเข้าร่วมพร้อมกรอกรหัสให้อัตโนมัติ'
              )
            : pick(
                lang,
                `Room ${view.roomCode} — players type it on the join screen.`,
                `ห้อง ${view.roomCode} — ผู้เล่นกรอกรหัสในหน้าเข้าร่วม`
              )
      }
    );
    window.setTimeout(() => setCopied((cur) => (cur === key ? null : cur)), 2200);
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
    window.setTimeout(() => setConfirmKick((cur) => (cur === playerId ? null : cur)), 6000);
  };

  return (
    <div className="host-grid host-grid-lobby">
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
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  aria-live="polite"
                  onClick={() => void copy(joinUrl, 'link')}
                >
                  <Icon name={copied === 'link' ? 'check' : 'link'} size={14} />
                  {copied === 'link'
                    ? pick(lang, 'Link copied', 'คัดลอกลิงก์แล้ว')
                    : pick(lang, 'Copy link', 'คัดลอกลิงก์')}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  aria-live="polite"
                  onClick={() => void copy(view.roomCode ?? '', 'code')}
                >
                  <Icon name={copied === 'code' ? 'check' : 'copy'} size={14} />
                  {copied === 'code'
                    ? pick(lang, 'Code copied', 'คัดลอกรหัสแล้ว')
                    : pick(lang, 'Copy code', 'คัดลอกรหัส')}
                </button>
              </div>
            </div>
            <div className="nw-join-qr">
              <QrCode
                value={joinUrl}
                label={pick(lang, `QR code to join room ${view.roomCode}`, `คิวอาร์โค้ดเข้าห้อง ${view.roomCode}`)}
              />
            </div>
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
                status: p.ready ? 'ready' : p.connected ? 'online' : 'offline',
                detail: p.ready
                  ? pick(lang, 'Card revealed and ready to start', 'เปิดการ์ดแล้ว พร้อมเริ่ม')
                  : !p.connected && p.lastSeenAt
                    ? lastSeenText(Date.now(), p.lastSeenAt, lang)
                    : undefined
              }))}
              dragId={dragId}
              onDragStart={setDragId}
              onDragEnd={() => setDragId(null)}
              onDropOn={dropOn}
              renderActions={(p, index) =>
                confirmKick === p.id ? (
                  <KickConfirm name={p.name} lang={lang} onCancel={() => setConfirmKick(null)} onKick={() => askKick(p.id)} />
                ) : (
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
                      className="btn btn-sm btn-icon btn-ghost kick-btn"
                      aria-label={kickNotice(lang, false, p.name)}
                      title={pick(lang, 'Kick player', 'เตะผู้เล่น')}
                      onClick={() => askKick(p.id)}
                    >
                      <Icon name="kick" size={14} />
                    </button>
                  </>
                )
              }
            />
          )}
        </section>

        <ReconnectRequests requests={view.reconnectRequests} lang={lang} send={send} />

        <section className="panel">
          <div className="panel-head">
            <h3>{pick(lang, 'Room settings', 'ตั้งค่าห้อง')}</h3>
          </div>
          <div>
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
            <TimerSettings settings={view.settings} lang={lang} send={send} />
          </div>
        </section>
      </div>

      <RoleSetup view={view} lang={lang} send={send} />
    </div>
  );
}

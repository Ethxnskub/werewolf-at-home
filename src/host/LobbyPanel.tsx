import { useEffect, useMemo, useRef, useState } from 'react';
import { ROLE_DEFINITIONS } from '../../shared/roles';
import { type Language, type ModeratorView } from '../api';
import { pick, teamLabel } from '../i18n';
import { Icon, MoonMark, QrCode } from '../components/ui';
import { PlayerRoster, type RosterPlayer } from '../components/PlayerRoster';
import { copyText } from '../clipboard';
import { toast } from '../components/Toast';
import { kickNotice, lastSeenText } from './helpers';
import {
  lineupWarnings,
  lineupsForCount,
  loadLineup,
  saveLineup,
  summarizeLineup,
  type RoleCounts
} from './lineups';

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
  const [counts, setCounts] = useState<RoleCounts>(() => {
    if (view.roleCounts && Object.keys(view.roleCounts).length > 0) return { ...view.roleCounts };
    return playerCount >= 5 ? loadLineup(playerCount) ?? {} : {};
  });
  const [roleQuery, setRoleQuery] = useState('');
  const visibleRoles = ROLE_DEFINITIONS.filter((role) => {
    const query = roleQuery.trim().toLowerCase();
    if (!query) return true;
    return `${role.en} ${role.th} ${role.team} ${role.descriptionEn} ${role.descriptionTh}`.toLowerCase().includes(query);
  });

  const total = Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const presets = useMemo(() => lineupsForCount(playerCount), [playerCount]);
  const summary = useMemo(() => summarizeLineup(counts, lang), [counts, lang]);
  const warnings = useMemo(() => lineupWarnings(counts, playerCount, lang), [counts, playerCount, lang]);
  const restoredRef = useRef(false);

  useEffect(() => {
    if (restoredRef.current || total !== 0 || playerCount < 5) return;
    const saved = loadLineup(playerCount);
    if (saved) {
      restoredRef.current = true;
      setCounts(saved);
    }
  }, [playerCount, total]);

  useEffect(() => {
    if (playerCount >= 5 && total === playerCount) saveLineup(counts);
  }, [counts, playerCount, total]);

  const balancedForRef = useRef<number | null>(null);

  useEffect(() => {
    const previous = balancedForRef.current;
    if (previous === null || previous === playerCount) return;
    balancedForRef.current = playerCount;
    if (playerCount < previous) return;
    setCounts((cur) => {
      const curTotal = Object.values(cur).reduce((sum, n) => sum + (Number(n) || 0), 0);
      if (curTotal !== previous) {
        balancedForRef.current = null;
        return cur;
      }
      return { ...cur, villager: (cur.villager ?? 0) + (playerCount - previous) };
    });
  }, [playerCount]);

  const applyPreset = (preset: { counts: RoleCounts }) => {
    const next = { ...preset.counts };
    setCounts(next);
    balancedForRef.current = playerCount;
    saveLineup(next);
    restoredRef.current = true;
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

  const changeCount = (roleKey: string, delta: number, maxCount: number) => {
    setCounts((prev) => {
      const next = Math.max(0, Math.min(maxCount, (prev[roleKey] ?? 0) + delta));
      return { ...prev, [roleKey]: next };
    });
  };

  const fillVillagers = () => {
    const others = Object.entries(counts)
      .filter(([roleKey]) => roleKey !== 'villager')
      .reduce((sum, [, n]) => sum + (Number(n) || 0), 0);
    balancedForRef.current = playerCount;
    setCounts((prev) => ({ ...prev, villager: Math.max(0, playerCount - others) }));
  };

  const canStart = playerCount >= 5 && playerCount <= 20 && total === playerCount;

  return (
    <div className="host-grid">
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
                    : pick(lang, 'Copy room code', 'คัดลอกรหัสห้อง')}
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
                {pick(lang, 'Waiting for players to join…', 'รอผู้เล่นเข้าห้อง…')}{' '}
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
                  : p.connected
                    ? undefined
                    : p.lastSeenAt
                      ? `${pick(lang, 'Offline', 'ออฟไลน์')} · ${lastSeenText(Date.now(), p.lastSeenAt, lang)}`
                      : pick(lang, 'Offline', 'ออฟไลน์')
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
                    className={`btn btn-sm btn-danger btn-icon kick-btn ${confirmKick === p.id ? 'kick-confirm' : ''}`}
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

        {view.reconnectRequests && view.reconnectRequests.length > 0 && (
          <section className="panel">
            <div className="panel-head">
              <h3>{pick(lang, 'Reconnect requests', 'คำขอ reconnect')}</h3>
              <span className="pill pill-warn">{view.reconnectRequests.length}</span>
            </div>
            <ul className="list">
              {view.reconnectRequests.map((r) => (
                <li key={r.id} className="list-item">
                  <span className="grow name">{r.name}</span>
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => send('reconnect.decide', { requestId: r.id, approve: true })}>
                    {pick(lang, 'Approve', 'อนุมัติ')}
                  </button>
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => send('reconnect.decide', { requestId: r.id, approve: false })}>
                    {pick(lang, 'Deny', 'ปฏิเสธ')}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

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
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>{pick(lang, 'Role setup', 'กำหนดบทบาท')}</h2>
          <span className={`pill ${total === playerCount ? 'pill-ok' : 'pill-warn'}`}>
            {total}/{playerCount}
          </span>
        </div>
        <div className="lineup-presets">
          <span className="section-label">{pick(lang, 'Quick lineups', 'ชุดบทบาทด่วน')}</span>
          {presets.length > 0 ? (
            <div className="lineup-preset-list">
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="btn btn-sm lineup-preset"
                  title={summarizeLineup(preset.counts, lang).join(' · ')}
                  onClick={() => applyPreset(preset)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="muted small">
              {pick(lang, 'Add 5 to 20 players to use quick lineups.', 'เพิ่มผู้เล่น 5 ถึง 20 คนเพื่อใช้ชุดบทบาทด่วน')}
            </span>
          )}
        </div>
        <div className="role-tools">
          <input
            type="search"
            className="input"
            value={roleQuery}
            onChange={(e) => setRoleQuery(e.target.value)}
            placeholder={pick(lang, 'Search roles…', 'ค้นหาบทบาท…')}
            aria-label={pick(lang, 'Search roles', 'ค้นหาบทบาท')}
          />
          <button type="button" className="btn btn-sm" onClick={fillVillagers}>
            {pick(lang, 'Fill remaining with Villagers', 'เติมชาวบ้านให้ครบ')}
          </button>
        </div>
        {warnings.length > 0 && (
          <div className="lineup-warning" role="status">
            <span className="lineup-warning-mark" aria-hidden="true">!</span>
            <span>{warnings.join(' ')}</span>
          </div>
        )}
        <div className="role-grid-wrap">
          <div className="role-chips" aria-live="polite" aria-label={pick(lang, 'Selected roles', 'บทบาทที่เลือก')}>
            {summary.length > 0 ? (
              summary.map((item) => (
                <span className="role-chip" key={item}>
                  {item}
                </span>
              ))
            ) : (
              <span className="muted small">{pick(lang, 'No roles selected yet.', 'ยังไม่ได้เลือกบทบาท')}</span>
            )}
          </div>
          <div className="role-grid">
            {visibleRoles.map((role) => {
              const count = counts[role.key] ?? 0;
              return (
                <div key={role.key} className={`role-row ${count > 0 ? 'active' : ''}`}>
                  <div className="role-row-head">
                    <strong>{lang === 'th' ? role.th : role.en}</strong>
                    <span className={`pill team-${role.team}`}>{teamLabel(role.team, lang)}</span>
                  </div>
                  <span className="muted small">{lang === 'th' ? role.descriptionTh : role.descriptionEn}</span>
                  <div className="stepper">
                    <button
                      type="button"
                      className="btn btn-sm btn-icon"
                      aria-label={`${pick(lang, 'Remove', 'ลด')} ${lang === 'th' ? role.th : role.en}`}
                      disabled={count <= 0}
                      onClick={() => changeCount(role.key, -1, role.maxCount)}
                    >
                      <Icon name="minus" size={14} />
                    </button>
                    <strong className="stepper-value">{count}</strong>
                    <button
                      type="button"
                      className="btn btn-sm btn-icon"
                      aria-label={`${pick(lang, 'Add', 'เพิ่ม')} ${lang === 'th' ? role.th : role.en}`}
                      disabled={count >= role.maxCount}
                      onClick={() => changeCount(role.key, 1, role.maxCount)}
                    >
                      <Icon name="plus" size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
            {visibleRoles.length === 0 && (
              <p className="muted small" style={{ gridColumn: '1 / -1', padding: '12px 0' }}>
                {pick(lang, 'No roles match that search.', 'ไม่มีบทบาทที่ตรงกับคำค้นหา')}
              </p>
            )}
          </div>
        </div>
        <div className="lobby-actions">
          <button
            type="button"
            className="btn btn-primary btn-lg btn-block"
            disabled={!canStart}
            onClick={() => {
              saveLineup(counts);
              void send('game.start', { roleCounts: counts, settings: view.settings });
            }}
          >
            {pick(lang, 'Deal roles and start', 'แจกบทบาทและเริ่มเกม')}
            {canStart && <Icon name="arrow-right" size={18} className="arrow" />}
          </button>
          {!canStart && (
            <span className="muted small">
              {playerCount < 5 || playerCount > 20
                ? pick(lang, 'A game needs 5 to 20 players.', 'ต้องมีผู้เล่น 5 ถึง 20 คน')
                : pick(lang, 'Role total must equal the number of players.', 'จำนวนบทบาทต้องเท่ากับจำนวนผู้เล่น')}
            </span>
          )}
        </div>
      </section>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { ROLE_DEFINITIONS } from '../../shared/roles';
import type { Language, ModeratorView } from '../api';
import { pick, teamLabel } from '../i18n';
import { FilterChips } from '../components/FilterChips';
import { LineupBar } from '../components/LineupBar';
import { roleArt } from '../components/RoleCard';
import { Icon } from '../components/ui';
import { BalanceMeter, signed } from './BalanceMeter';
import { lineupWarnings, lineupsForCount, loadLineup, saveLineup, summarizeLineup, type RoleCounts } from './lineups';
import type { Send } from '../room/useSend';
import { SavedLineups } from './SavedLineups';

type RoleFilter = 'all' | 'play' | 'village' | 'wolf' | 'vampire' | 'solo';

/** Which roles go into the deck. Kept on this device until the moderator deals. */
export function RoleSetup({
  view,
  lang,
  send,
  onMissing
}: {
  view: ModeratorView;
  lang: Language;
  send: Send;
  /** How many seats still need a role; negative when there are too many. */
  onMissing?: (missing: number) => void;
}) {
  const playerCount = view.players.length;
  const [counts, setCounts] = useState<RoleCounts>(() => {
    if (view.roleCounts && Object.keys(view.roleCounts).length > 0) return { ...view.roleCounts };
    return playerCount >= 5 ? loadLineup(playerCount) ?? {} : {};
  });
  const [roleQuery, setRoleQuery] = useState('');
  const [filter, setFilter] = useState<RoleFilter>('all');
  const query = roleQuery.trim().toLowerCase();
  const matching = ROLE_DEFINITIONS.filter(
    (role) =>
      !query ||
      `${role.en} ${role.th} ${role.team} ${role.descriptionEn} ${role.descriptionTh}`.toLowerCase().includes(query)
  );
  const inFilter = (role: (typeof ROLE_DEFINITIONS)[number], key: RoleFilter) =>
    key === 'all' || (key === 'play' ? (counts[role.key] ?? 0) > 0 : role.team === key);
  const visibleRoles = matching.filter((role) => inFilter(role, filter));
  const chips = (['all', 'play', 'village', 'wolf', 'vampire', 'solo'] as const).map((value) => ({
    value,
    label:
      value === 'all'
        ? pick(lang, 'All', 'ทั้งหมด')
        : value === 'play'
          ? pick(lang, 'In play', 'ที่เลือก')
          : teamLabel(value, lang),
    count: matching.filter((role) => inFilter(role, value)).length
  }));

  const total = Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const presets = useMemo(() => lineupsForCount(playerCount), [playerCount]);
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
    setRoleQuery('');
    setFilter('play');
  };

  const changeCount = (roleKey: string, delta: number, maxCount: number) => {
    setCounts((prev) => {
      const next = Math.max(0, Math.min(maxCount, (prev[roleKey] ?? 0) + delta));
      return { ...prev, [roleKey]: next };
    });
  };

  const missing = playerCount - total;
  useEffect(() => onMissing?.(missing), [missing, onMissing]);
  const villagersToFill = Math.max(0, (counts.villager ?? 0) + missing);
  const canFill = playerCount > 0 && missing !== 0 && villagersToFill !== (counts.villager ?? 0);
  const fillVillagers = () => {
    balancedForRef.current = playerCount;
    setCounts((prev) => ({ ...prev, villager: villagersToFill }));
  };

  const canStart = playerCount >= 5 && playerCount <= 20 && missing === 0;
  const status =
    playerCount === 0
      ? pick(lang, 'Seats appear here as players join.', 'ที่นั่งจะแสดงที่นี่เมื่อมีผู้เล่นเข้าห้อง')
      : missing > 0
        ? pick(lang, `Pick ${missing} more ${missing === 1 ? 'role' : 'roles'}`, `เลือกอีก ${missing} บทบาท`)
        : missing < 0
          ? pick(lang, `Take out ${-missing} ${missing === -1 ? 'role' : 'roles'}`, `เอาออก ${-missing} บทบาท`)
          : warnings.length > 0
            ? warnings.join(' ')
            : '';

  return (
    <section className="panel role-setup">
      <div className="panel-head">
        <h2>{pick(lang, 'Role setup', 'กำหนดบทบาท')}</h2>
        {presets.length > 0 && (
          <div className="lineup-preset-list" role="group" aria-label={pick(lang, 'Quick lineups', 'ชุดบทบาทด่วน')}>
            {presets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="btn btn-sm lineup-preset"
                title={summarizeLineup(preset.counts, lang).join(' / ')}
                onClick={() => applyPreset(preset)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <SavedLineups counts={counts} seats={playerCount} lang={lang} onLoad={applyPreset} />

      <div
        className="role-setup-status"
        data-state={
          playerCount === 0 && total === 0
            ? 'empty'
            : canStart && warnings.length === 0
              ? 'ready'
              : missing < 0
                ? 'over'
                : undefined
        }
      >
        <LineupBar counts={counts} seats={playerCount} lang={lang} />
        {/* A full bar already says that every seat has a role, so the line goes when there is nothing to do. */}
        <div className="role-setup-line" hidden={!status}>
          <span role="status">{status}</span>
          {canFill && (
            <button type="button" className="btn btn-sm" onClick={fillVillagers}>
              {missing > 0
                ? pick(lang, 'Fill remaining with Villagers', 'เติมชาวบ้านให้ครบ')
                : pick(lang, 'Take out Villagers', 'เอาชาวบ้านออก')}
            </button>
          )}
        </div>
        <BalanceMeter counts={counts} lang={lang} />
        {view.settings.auto && (counts.teenage_werewolf ?? 0) > 0 && (
          <p className="small muted">
            {pick(
              lang,
              'Nobody judges the Teenage Werewolf in an automatic game. They play like any other Werewolf.',
              'เกมอัตโนมัติไม่มีใครตัดสินวัยรุ่นมนุษย์หมาป่า จึงเล่นเหมือนมนุษย์หมาป่าทั่วไป'
            )}
          </p>
        )}
      </div>

      <input
        type="search"
        className="input"
        value={roleQuery}
        onChange={(e) => setRoleQuery(e.target.value)}
        placeholder={pick(lang, 'Search roles…', 'ค้นหาบทบาท…')}
        aria-label={pick(lang, 'Search roles', 'ค้นหาบทบาท')}
      />
      <FilterChips label={pick(lang, 'Filter roles', 'กรองบทบาท')} chips={chips} value={filter} onChange={setFilter} />

      <ul className="role-picks" tabIndex={0} aria-label={pick(lang, 'Roles', 'บทบาท')}>
        {visibleRoles.map((role) => {
          const count = counts[role.key] ?? 0;
          const name = lang === 'th' ? role.th : role.en;
          const description = lang === 'th' ? role.descriptionTh : role.descriptionEn;
          const art = roleArt(role.key, 'small');
          return (
            <li key={role.key} className="role-pick" data-team={role.team} data-picked={count > 0 || undefined}>
              <span className="role-pick-art" aria-hidden="true">
                {art && <img src={art} alt="" width={168} height={228} loading="lazy" decoding="async" />}
              </span>
              <span className="role-pick-copy">
                <strong>
                  {name}{' '}
                  <span className="role-strength" title={pick(lang, 'Strength for the village', 'น้ำหนักต่อฝ่ายชาวบ้าน')}>
                    {signed(role.value)}
                  </span>
                </strong>
                <span>{description}</span>
              </span>
              <span className="role-pick-stepper">
                {count > 0 && (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-icon"
                      aria-label={`${pick(lang, 'Remove', 'ลด')} ${name}`}
                      onClick={() => changeCount(role.key, -1, role.maxCount)}
                    >
                      <Icon name="minus" size={14} />
                    </button>
                    <strong className="stepper-value">{count}</strong>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-icon"
                  aria-label={`${pick(lang, 'Add', 'เพิ่ม')} ${name}`}
                  disabled={count >= role.maxCount}
                  onClick={() => changeCount(role.key, 1, role.maxCount)}
                >
                  <Icon name="plus" size={14} />
                </button>
              </span>
            </li>
          );
        })}
        {visibleRoles.length === 0 && (
          <li className="role-picks-empty muted small">
            {filter === 'play' && !query
              ? pick(lang, 'No roles picked yet. Start from a quick lineup or add roles one by one.', 'ยังไม่ได้เลือกบทบาท เริ่มจากชุดด่วนหรือเพิ่มทีละบทบาท')
              : pick(lang, 'No roles match that search.', 'ไม่มีบทบาทที่ตรงกับคำค้นหา')}
          </li>
        )}
      </ul>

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
        {(playerCount < 5 || playerCount > 20) && (
          <span className="muted small">{pick(lang, 'A game needs 5 to 20 players.', 'ต้องมีผู้เล่น 5 ถึง 20 คน')}</span>
        )}
      </div>
    </section>
  );
}

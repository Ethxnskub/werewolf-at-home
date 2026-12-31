import { useMemo, useState } from 'react';
import { ROLE_DEFINITIONS } from '../../shared/roles';
import type { Language, ModeratorView } from '../api';
import { pick } from '../i18n';
import { LineupBar } from '../components/LineupBar';
import { Icon } from '../components/ui';
import { BalanceMeter } from './BalanceMeter';
import { lineupWarnings, summarizeLineup, type RoleCounts } from './lineups';

const MIN_PLAYERS = 5;
const MAX_PLAYERS = 20;

function totalOf(counts: RoleCounts): number {
  return Object.values(counts).reduce((sum, n) => sum + n, 0);
}

/**
 * Fits the last lineup to the next game's player count. `picks` holds the
 * moderator's choice per extra seat (roles to add) or per missing seat (roles
 * to take out); unset or no longer possible choices fall back to a Villager.
 */
export function fitLineup(
  base: RoleCounts,
  playerCount: number,
  picks: Array<string | undefined>
): { counts: RoleCounts; chosen: string[]; mode: 'add' | 'remove' } {
  const counts = { ...base };
  const diff = playerCount - totalOf(base);
  const mode = diff < 0 ? 'remove' : 'add';
  const chosen: string[] = [];
  for (let i = 0; i < Math.abs(diff); i += 1) {
    const allowed = ROLE_DEFINITIONS.filter((def) =>
      mode === 'add' ? (counts[def.key] ?? 0) < def.maxCount : (counts[def.key] ?? 0) > 0
    );
    const key = (allowed.find((def) => def.key === picks[i]) ?? allowed.find((def) => def.key === 'villager') ?? allowed[0])?.key;
    if (!key) break;
    counts[key] = (counts[key] ?? 0) + (mode === 'add' ? 1 : -1);
    chosen.push(key);
  }
  return { counts, chosen, mode };
}

/** Between games: who joins, and which roles go into the deck for them. */
export function NextGamePanel({
  view,
  lang,
  send
}: {
  view: Pick<ModeratorView, 'players' | 'spectators' | 'roleCounts'>;
  lang: Language;
  send: (event: string, payload?: unknown) => Promise<void>;
}) {
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const [picks, setPicks] = useState<Array<string | undefined>>([]);
  const [busy, setBusy] = useState(false);
  const joining = view.spectators.filter((s) => choices[s.id] ?? s.connected);
  const playerCount = view.players.length + joining.length;
  const { counts, chosen, mode } = useMemo(
    () => fitLineup(view.roleCounts, playerCount, picks),
    [view.roleCounts, playerCount, picks]
  );
  const warnings = lineupWarnings(counts, playerCount, lang);
  const canStart = playerCount >= MIN_PLAYERS && playerCount <= MAX_PLAYERS && totalOf(counts) === playerCount;

  const start = async () => {
    setBusy(true);
    await send('game.playAgain', { spectatorIds: joining.map((s) => s.id), roleCounts: counts });
    setBusy(false);
  };

  return (
    <section className="panel next-game" aria-label={pick(lang, 'Next game', 'เกมถัดไป')}>
      <div className="panel-head">
        <h2>{pick(lang, 'Next game', 'เกมถัดไป')}</h2>
        <span className="pill pill-accent">
          {playerCount} {pick(lang, 'players', 'ผู้เล่น')}
        </span>
      </div>

      {view.spectators.length > 0 && (
        <fieldset className="next-game-group">
          <legend>{pick(lang, 'New players waiting to join', 'ผู้เล่นใหม่ที่รอเข้าร่วม')}</legend>
          <ul className="role-seen-grid">
            {view.spectators.map((s) => (
              <li key={s.id}>
                <label className="role-seen-item next-game-person">
                  <input
                    type="checkbox"
                    checked={choices[s.id] ?? s.connected}
                    onChange={(e) => setChoices((prev) => ({ ...prev, [s.id]: e.target.checked }))}
                  />
                  <span className="role-seen-name">{s.name}</span>
                  <span className="small muted">
                    {s.connected ? pick(lang, 'Watching', 'กำลังรับชม') : pick(lang, 'Offline', 'ออฟไลน์')}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      {chosen.length > 0 && (
        <fieldset className="next-game-group">
          <legend>
            {mode === 'add'
              ? pick(lang, 'Which role should be added?', 'เพิ่มบทบาทอะไรดี?')
              : pick(lang, 'Which role should be taken out?', 'เอาบทบาทอะไรออกดี?')}
          </legend>
          <p className="small muted">
            {mode === 'add'
              ? pick(
                  lang,
                  'One more role for each new player. All roles are shuffled, so anyone can get it.',
                  'เพิ่มหนึ่งบทบาทต่อผู้เล่นใหม่หนึ่งคน บทบาททั้งหมดจะถูกสับใหม่ ใครก็อาจได้รับ'
                )
              : pick(lang, 'There are fewer players than last time.', 'มีผู้เล่นน้อยกว่าครั้งที่แล้ว')}
          </p>
          <div className="next-game-picks">
            {chosen.map((key, i) => (
              <select
                key={i}
                className="input"
                aria-label={
                  mode === 'add'
                    ? pick(lang, `Role to add ${i + 1}`, `บทบาทที่จะเพิ่ม ${i + 1}`)
                    : pick(lang, `Role to take out ${i + 1}`, `บทบาทที่จะเอาออก ${i + 1}`)
                }
                value={key}
                onChange={(e) => {
                  const next = [...chosen] as Array<string | undefined>;
                  next[i] = e.target.value;
                  setPicks(next);
                }}
              >
                {ROLE_DEFINITIONS.filter(
                  (def) =>
                    def.key === key ||
                    (mode === 'add' ? (counts[def.key] ?? 0) < def.maxCount : (counts[def.key] ?? 0) > 0)
                ).map((def) => (
                  <option key={def.key} value={def.key}>
                    {lang === 'th' ? def.th : def.en}
                  </option>
                ))}
              </select>
            ))}
          </div>
        </fieldset>
      )}

      <p className="next-game-lineup">
        <span className="section-label">{pick(lang, 'Roles in the next game', 'บทบาทในเกมถัดไป')}</span>
        {summarizeLineup(counts, lang).join(' / ')}
      </p>
      <LineupBar counts={counts} seats={playerCount} lang={lang} />
      <BalanceMeter counts={counts} lang={lang} />
      {warnings.map((warning) => (
        <p key={warning} className="small muted">
          {warning}
        </p>
      ))}
      {!canStart && (
        <p className="small muted">{pick(lang, 'A game needs 5 to 20 players.', 'ต้องมีผู้เล่น 5 ถึง 20 คน')}</p>
      )}
      <button type="button" className="btn btn-primary btn-lg" disabled={!canStart || busy} onClick={() => void start()}>
        {pick(lang, 'Start the next game', 'เริ่มเกมถัดไป')}
        <Icon name="arrow-right" size={18} className="arrow" />
      </button>
    </section>
  );
}

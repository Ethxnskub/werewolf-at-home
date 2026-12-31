import { ROLE_DEFINITIONS } from '../../shared/roles';
import type { Language } from '../api';
import { pick, teamLabel } from '../i18n';

// Adapted from 21st.dev "Partition Bar" by @8starlabs: parts of a whole in one
// row, with their names below. Here every part is a seat, so a missing or
// extra role is a gap or a red seat instead of a slightly wrong percentage.

const TEAMS = ['wolf', 'vampire', 'solo', 'village'] as const;

export function LineupBar({
  counts,
  seats,
  lang
}: {
  counts: Record<string, number>;
  seats: number;
  lang: Language;
}) {
  const teams = TEAMS.map((team) => ({
    team,
    count: ROLE_DEFINITIONS.filter((def) => def.team === team).reduce((sum, def) => sum + (counts[def.key] ?? 0), 0)
  })).filter((entry) => entry.count > 0);
  const taken = teams.flatMap((entry) => Array.from({ length: entry.count }, () => entry.team));
  const open = Math.max(0, seats - taken.length);
  const extra = Math.max(0, taken.length - seats);
  const legend = [
    ...teams.map((entry) => ({ key: entry.team as string, label: teamLabel(entry.team, lang), count: entry.count })),
    ...(open > 0 ? [{ key: 'open', label: pick(lang, 'Open', 'ว่าง'), count: open }] : [])
  ];
  if (taken.length + open === 0) return null;
  return (
    <div className="lineup-bar">
      <div className="lineup-seats" aria-hidden="true">
        {taken.map((team, index) => (
          <span key={index} data-team={team} data-extra={index >= seats || undefined} />
        ))}
        {Array.from({ length: open }, (_, index) => (
          <span key={`open-${index}`} data-team="open" />
        ))}
      </div>
      <ul className="lineup-legend">
        {legend.map((entry) => (
          <li key={entry.key} data-team={entry.key}>
            {entry.label} <strong>{entry.count}</strong>
          </li>
        ))}
        {extra > 0 && (
          <li data-team="extra">
            {pick(lang, 'Too many', 'เกิน')} <strong>{extra}</strong>
          </li>
        )}
      </ul>
    </div>
  );
}

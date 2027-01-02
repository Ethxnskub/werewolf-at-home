import { MAX_LINEUP_NAME, type SavedLineup } from '../../shared/lineups.js';
import { all, run } from '../db.js';

/** More would not fit on a screen, and nobody would find theirs again. */
const MAX_LINEUPS = 40;

const keyOf = (name: string) => name.trim().toLowerCase();

/** Role setups with a name. They belong to whoever has the moderator password, on any device. */
export async function listLineups(): Promise<SavedLineup[]> {
  const rows = await all<{ name: string; counts_json: string }>('SELECT name, counts_json FROM lineups ORDER BY updated_at DESC, rowid DESC');
  return rows.map(({ name, counts_json }) => ({ name, counts: JSON.parse(counts_json) as SavedLineup['counts'] }));
}

/** The same name again replaces what was saved under it. False when there is no room for another one. */
export async function saveNamedLineup({ name, counts }: SavedLineup): Promise<boolean> {
  const saved = await run(
    `INSERT INTO lineups (name_key, name, counts_json, updated_at)
     SELECT ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM lineups WHERE name_key != ?) < ?
     ON CONFLICT(name_key) DO UPDATE SET name = excluded.name, counts_json = excluded.counts_json, updated_at = excluded.updated_at`,
    keyOf(name),
    name.trim().slice(0, MAX_LINEUP_NAME),
    JSON.stringify(counts),
    Date.now(),
    keyOf(name),
    MAX_LINEUPS,
  );
  return saved > 0;
}

export async function deleteLineup(name: string): Promise<boolean> {
  return (await run('DELETE FROM lineups WHERE name_key = ?', keyOf(name))) > 0;
}

import { useEffect, useState, type FormEvent } from 'react';
import { MAX_LINEUP_NAME, type SavedLineup } from '../../shared/lineups';
import { ApiError, fetchLineups, removeLineup, storeLineup, type Language } from '../api';
import { Icon } from '../components/ui';
import { useSecondTap } from '../hooks';
import { pick } from '../i18n';
import { summarizeLineup, type RoleCounts } from './lineups';

const sizeOf = (counts: RoleCounts) => Object.values(counts).reduce((sum, count) => sum + count, 0);

/** Role setups the moderator has given a name, on whatever device that was. */
export function SavedLineups({ counts, seats, lang, onLoad }: { counts: RoleCounts; seats: number; lang: Language; onLoad: (lineup: SavedLineup) => void }) {
  const [lineups, setLineups] = useState<SavedLineup[]>([]);
  const [naming, setNaming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const askDelete = useSecondTap<string>(4000);
  useEffect(() => {
    // Nice to have: without an answer the quick lineups are still there.
    fetchLineups().then(setLineups, () => undefined);
  }, []);
  const size = sizeOf(counts);
  const canSave = size >= 5 && size <= 20;
  // Those that fit the table come first.
  const sorted = [...lineups].sort((a, b) => Number(sizeOf(b.counts) === seats) - Number(sizeOf(a.counts) === seats));
  const replaces = lineups.some((lineup) => lineup.name.toLowerCase() === name.trim().toLowerCase());

  const change = async (work: Promise<SavedLineup[]>) => {
    setBusy(true);
    setError('');
    const done = await work.then(
      (next) => {
        setLineups(next);
        if (next.length === 0) setEditing(false);
        return true;
      },
      (problem: unknown) => {
        const full = problem instanceof ApiError && problem.message === 'too_many_lineups';
        setError(full ? pick(lang, 'That is as many as fit. Delete one first.', 'เก็บได้เท่านี้ ลบชุดเก่าก่อน') : pick(lang, 'That did not work. Try again.', 'ไม่สำเร็จ ลองอีกครั้ง'));
        return false;
      }
    );
    setBusy(false);
    return done;
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const chosen = Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0));
    if (!name.trim() || !(await change(storeLineup({ name: name.trim(), counts: chosen })))) return;
    setNaming(false);
    setName('');
  };

  if (lineups.length === 0 && !canSave) return null;
  return (
    <div className="saved-lineups" role="group" aria-label={pick(lang, 'Your lineups', 'ชุดบทบาทของคุณ')}>
      <div className="saved-lineups-head">
        <span className="section-label">{pick(lang, 'Your lineups', 'ชุดบทบาทของคุณ')}</span>
        {lineups.length > 0 && (
          <button type="button" className="btn btn-sm btn-ghost" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? pick(lang, 'Done', 'เสร็จ') : pick(lang, 'Edit', 'แก้ไข')}
          </button>
        )}
      </div>
      <div className="saved-lineups-list">
        {sorted.map((lineup) => {
          const people = sizeOf(lineup.counts);
          const asking = askDelete.armed === lineup.name;
          return editing ? (
            <button
              key={lineup.name}
              type="button"
              className={`btn btn-sm ${asking ? 'btn-danger' : ''}`}
              disabled={busy}
              aria-label={asking ? pick(lang, `Confirm: delete ${lineup.name}`, `ยืนยันลบ ${lineup.name}`) : pick(lang, `Delete ${lineup.name}`, `ลบ ${lineup.name}`)}
              onClick={() => {
                if (askDelete.press(lineup.name)) void change(removeLineup(lineup.name));
              }}
            >
              <Icon name="trash" size={14} />
              {asking ? pick(lang, 'Delete?', 'ลบ?') : lineup.name}
            </button>
          ) : (
            <button
              key={lineup.name}
              type="button"
              className="btn btn-sm lineup-preset"
              data-fits={people === seats || undefined}
              title={summarizeLineup(lineup.counts, lang).join(' / ')}
              onClick={() => onLoad(lineup)}
            >
              {lineup.name}
              <span className="lineup-size" aria-label={pick(lang, `${people} players`, `${people} คน`)}>
                {people}
              </span>
            </button>
          );
        })}
        {!editing && !naming && canSave && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNaming(true)}>
            <Icon name="plus" size={14} />
            {pick(lang, 'Save this one', 'บันทึกชุดนี้')}
          </button>
        )}
      </div>
      {naming && !editing && (
        <form className="saved-lineups-form" onSubmit={(event) => void save(event)}>
          <input
            className="input"
            value={name}
            maxLength={MAX_LINEUP_NAME}
            autoComplete="off"
            autoFocus
            placeholder={pick(lang, 'Friday night', 'คืนวันศุกร์')}
            aria-label={pick(lang, 'Name of this lineup', 'ชื่อชุดบทบาทนี้')}
            onChange={(event) => setName(event.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
            {replaces ? pick(lang, 'Replace', 'แทนที่') : pick(lang, 'Save', 'บันทึก')}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setNaming(false)}>
            {pick(lang, 'Cancel', 'ยกเลิก')}
          </button>
        </form>
      )}
      {error && (
        <p className="error small" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

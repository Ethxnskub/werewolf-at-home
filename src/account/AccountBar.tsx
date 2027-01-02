import { useEffect, useRef, useState, type FormEvent } from 'react';
import { deleteAccount, fetchAccountRecord, logOut, type AccountView, type Language } from '../api';
import type { AccountProfile, AccountRecord, Side } from '../../shared/accounts';
import { Avatar } from '../components/Avatar';
import { Modal } from '../components/Modal';
import { roleArt } from '../components/RoleCard';
import { Icon } from '../components/ui';
import { pick, roleLabel } from '../i18n';
import { endSession } from './account';
import { problemOf } from './problems';

/** Whose account this device plays with, and the way out of it. */
export function AccountBar({ account, lang }: { account: AccountView; lang: Language }) {
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [record, setRecord] = useState<AccountRecord | null>(null);
  const outRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Nice to know and nothing more: without an answer the sheet just does not show it.
    if (open) fetchAccountRecord().then(setRecord, () => undefined);
  }, [open]);
  const close = () => {
    setOpen(false);
    setDeleting(false);
    setPassword('');
    setError('');
  };
  const leave = async () => {
    setBusy(true);
    // The server forgets the login by itself in time, should it not hear this.
    await logOut().catch(() => undefined);
    endSession();
  };
  const remove = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await deleteAccount(password);
      endSession();
    } catch (problem) {
      setError(problemOf(problem, lang).text);
      setBusy(false);
    }
  };
  return (
    <div className="account-bar">
      <span className="account-who">
        <Avatar className="account-face" name={account.username} />
        <span>
          {pick(lang, 'Logged in as', 'เข้าสู่ระบบเป็น')} <strong>{account.username}</strong>
        </span>
      </span>
      <button type="button" className="btn btn-sm btn-ghost" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {pick(lang, 'Account', 'บัญชี')}
      </button>
      <Modal
        open={open}
        onClose={close}
        title={account.username}
        description={account.email}
        closeLabel={pick(lang, 'Close', 'ปิด')}
        initialFocusRef={outRef}
        maxWidth={420}
      >
        {deleting ? (
          <form className="account-delete" onSubmit={(event) => void remove(event)} noValidate>
            <p>
              {pick(
                lang,
                'This deletes your account, your Gmail and your place on the leaderboard. Past games keep only the nickname. It cannot be undone.',
                'ลบบัญชี Gmail และอันดับของคุณ เกมที่ผ่านมาจะเหลือเพียงชื่อเล่น และกู้คืนไม่ได้'
              )}
            </p>
            <div className="field">
              <label htmlFor="account-delete-password">{pick(lang, 'Your password', 'รหัสผ่านของคุณ')}</label>
              <input
                id="account-delete-password"
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn-danger btn-block" disabled={busy || !password}>
              <Icon name="trash" size={16} />
              {pick(lang, 'Delete for good', 'ลบถาวร')}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setDeleting(false)}>
              {pick(lang, 'Keep my account', 'เก็บบัญชีไว้')}
            </button>
          </form>
        ) : (
          <div className="account-delete">
            <Record record={record} lang={lang} />
            <button ref={outRef} type="button" className="btn btn-lg btn-block" disabled={busy} onClick={() => void leave()}>
              <Icon name="leave" size={18} />
              {pick(lang, 'Log out', 'ออกจากระบบ')}
            </button>
            <button type="button" className="btn btn-ghost btn-block" onClick={() => setDeleting(true)}>
              {pick(lang, 'Delete my account', 'ลบบัญชีของฉัน')}
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Record({ record, lang }: { record: AccountRecord | null; lang: Language }) {
  if (record?.games === 0) {
    return (
      <p className="account-record-empty small muted">
        {pick(lang, 'Finish your first game and your record shows here.', 'เล่นจบเกมแรกแล้วสถิติของคุณจะแสดงที่นี่')}
      </p>
    );
  }
  const tiles: Array<[string, string]> = [
    [pick(lang, 'Games', 'เกม'), record ? String(record.games) : '–'],
    [pick(lang, 'Wins', 'ชนะ'), record ? String(record.wins) : '–'],
    [pick(lang, 'Rank', 'อันดับ'), record ? `${record.rank}/${record.people}` : '–']
  ];
  return (
    <>
      <dl className="account-record" aria-busy={!record}>
        {tiles.map(([label, value]) => (
          <div key={label}>
            <dt className="small muted">{label}</dt>
            <dd className="tabular">{value}</dd>
          </div>
        ))}
      </dl>
      {record?.profile && <Profile profile={record.profile} lang={lang} />}
    </>
  );
}

function sideText(side: Side, lang: Language): string {
  if (side === 'wolf') return pick(lang, 'With the wolves', 'ฝ่ายหมาป่า');
  return side === 'village' ? pick(lang, 'With the village', 'ฝ่ายชาวบ้าน') : pick(lang, 'On your own', 'ฝ่ายเดี่ยว');
}

/** How they play: what they win with, what they are dealt, and whether they are on a roll. */
function Profile({ profile: { sides, topRole, streak, bestStreak }, lang }: { profile: AccountProfile; lang: Language }) {
  const played = (['village', 'wolf', 'solo'] as const).filter((side) => sides[side].games > 0);
  const role = roleLabel(topRole.roleKey, lang);
  const art = roleArt(topRole.roleKey, 'small');
  return (
    <div className="profile">
      <ul className="profile-sides">
        {played.map((side) => {
          const { games, wins } = sides[side];
          const rate = Math.round((wins / games) * 100);
          return (
            <li key={side} data-side={side}>
              <span>{sideText(side, lang)}</span>
              <span className="tabular">
                <strong>{rate}%</strong> <span className="small muted">{pick(lang, `${wins} of ${games}`, `${wins} จาก ${games}`)}</span>
              </span>
              <span className="profile-bar" aria-hidden="true">
                <span style={{ width: `${rate}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
      <div className="profile-row">
        {art && <img src={art} alt="" width={42} height={57} decoding="async" />}
        <p>
          <span className="small muted">{pick(lang, 'Dealt most often', 'ได้รับบ่อยที่สุด')}</span>
          <strong>{role}</strong>
          <span className="small muted">{pick(lang, topRole.games === 1 ? 'once' : `${topRole.games} times`, `${topRole.games} ครั้ง`)}</span>
        </p>
        <p>
          <span className="small muted">{pick(lang, 'Wins in a row', 'ชนะติดต่อกัน')}</span>
          <strong className="tabular">{streak}</strong>
          <span className="small muted">{pick(lang, `Best: ${bestStreak}`, `สูงสุด ${bestStreak}`)}</span>
        </p>
      </div>
    </div>
  );
}

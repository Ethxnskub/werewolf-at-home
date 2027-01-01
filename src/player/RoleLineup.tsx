import { useState, type CSSProperties } from 'react';
import type { Language, PlayerRoleEntry } from '../api';
import { LineupBar } from '../components/LineupBar';
import { roleArt } from '../components/RoleCard';
import { MoonMark } from '../components/ui';
import { pick, teamLabel } from '../i18n';
import { roleKeyByName } from '../preload';

/** Which roles are in the game and how many of each, but not who has them. A tap tells what a role does. */
export function RoleLineup({ roles, lang }: { roles: PlayerRoleEntry[]; lang: Language }) {
  const [asked, setAsked] = useState<string | null>(null);
  const role = roles.find(({ en }) => en === asked);
  const dealt = roles.reduce((sum, { count }) => sum + count, 0);
  // On a wide screen, so that the last row is not one card on its own.
  const columns = [5, 4, 6].find((each) => roles.length % each !== 1) ?? 5;
  return (
    <div className="role-lineup">
      <LineupBar counts={Object.fromEntries(roles.map(({ en, count }) => [roleKeyByName(en), count]))} seats={dealt} lang={lang} />
      <ul className="role-lineup-grid" style={{ '--wide': columns } as CSSProperties}>
        {roles.map(({ en, th, count }, index) => {
          const art = roleArt(roleKeyByName(en), 'small');
          return (
            <li key={en} style={{ '--i': index } as CSSProperties}>
              <button type="button" className="role-lineup-card" aria-pressed={asked === en} onClick={() => setAsked(asked === en ? null : en)}>
                <span className="role-lineup-art">
                  {art ? <img src={art} alt="" decoding="async" /> : <MoonMark size={26} />}
                  <strong className="role-lineup-count" data-many={count > 1 || undefined}>
                    ×{count}
                  </strong>
                </span>
                <span className="role-lineup-name">{lang === 'th' ? th : en}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="role-lineup-about" role="status">
        {role ? (
          <div key={role.en}>
            <strong>{lang === 'th' ? role.th : role.en}</strong>
            <span className={`pill team-${role.team}`}>{teamLabel(role.team, lang)}</span>
            <p className="small">{lang === 'th' ? role.descriptionTh : role.descriptionEn}</p>
          </div>
        ) : (
          <p className="small muted">{pick(lang, 'Tap a card to see what it does.', 'แตะการ์ดเพื่อดูว่าบทบาทนั้นทำอะไร')}</p>
        )}
      </div>
    </div>
  );
}

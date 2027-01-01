import type { CSSProperties } from 'react';
import { ROLE_DEFINITIONS } from '../../shared/roles';
import type { Language, PlayerRoleEntry } from '../api';
import { LineupBar } from '../components/LineupBar';
import { roleArt } from '../components/RoleCard';
import { MoonMark } from '../components/ui';

/** Players receive the roles in play by name only, so that no screen of theirs holds a role's key. */
const keyOf = (name: string) => ROLE_DEFINITIONS.find(({ en }) => en === name)?.key ?? name;

/** Which roles are in the game and how many of each, but not who has them. */
export function RoleLineup({ roles, lang }: { roles: PlayerRoleEntry[]; lang: Language }) {
  const dealt = roles.reduce((sum, { count }) => sum + count, 0);
  // On a wide screen, so that the last row is not one card on its own.
  const columns = [5, 4, 6].find((each) => roles.length % each !== 1) ?? 5;
  return (
    <div className="role-lineup">
      <LineupBar counts={Object.fromEntries(roles.map(({ en, count }) => [keyOf(en), count]))} seats={dealt} lang={lang} />
      <ul className="role-lineup-grid" style={{ '--wide': columns } as CSSProperties}>
        {roles.map(({ en, th, count }, index) => {
          const art = roleArt(keyOf(en), 'small');
          return (
            <li key={en} className="role-lineup-card" style={{ '--i': index } as CSSProperties}>
              <span className="role-lineup-art">
                {art ? <img src={art} alt="" decoding="async" /> : <MoonMark size={26} />}
                <strong className="role-lineup-count" data-many={count > 1 || undefined}>
                  ×{count}
                </strong>
              </span>
              <span className="role-lineup-name">{lang === 'th' ? th : en}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

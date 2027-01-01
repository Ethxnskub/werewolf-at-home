import type { CSSProperties } from 'react';
import type { Language } from '../../shared/views';
import { roleDefinition } from '../../shared/roles';
import { pick, teamLabel } from '../i18n';
import { MoonMark } from './ui';

export const ROLE_CARD_KEYS = new Set([
  'villager',
  'seer',
  'apprentice_seer',
  'aura_seer',
  'bodyguard',
  'witch',
  'hunter',
  'mayor',
  'prince',
  'lycan',
  'cupid',
  'mason',
  'priest',
  'pi',
  'tough_guy',
  'diseased',
  'spellcaster',
  'old_hag',
  'troublemaker',
  'pacifist',
  'idiot',
  'ghost',
  'drunk',
  'doppelganger',
  'werewolf',
  'wolf_cub',
  'lone_wolf',
  'teenage_werewolf',
  'minion',
  'sorcerer',
  'cursed',
  'tanner',
  'hoodlum',
  'cult_leader',
  'vampire',
  'alpha_wolf',
  'huntress',
  'mad_bomber',
  'magician',
  'martyr',
  'mentalist',
  'mystic_seer',
  'old_man',
  'revealer'
]);

/** `small` is for lists, where the card is no bigger than a thumbnail. */
export function roleArt(key?: string | null, size: 'full' | 'small' = 'full'): string | null {
  if (!key || !ROLE_CARD_KEYS.has(key)) return null;
  return `/cards/${size === 'small' ? 'small/' : ''}role-${key}.webp`;
}

/** Both sides of a role card. The parent `.role-flip` turns it over with `.flipped`. */
export function RoleCardFaces({
  roleKey,
  roleName,
  hint,
  lang
}: {
  roleKey?: string | null;
  roleName: string;
  hint: string;
  lang: Language;
}) {
  const art = roleArt(roleKey);
  return (
    <>
      <span className="role-reveal" aria-hidden="true">
        <span className="role-reveal-ring" />
        <span className="role-reveal-ring role-reveal-ring-2" />
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className="role-reveal-spark" style={{ '--i': i } as CSSProperties} />
        ))}
      </span>
      <span className="role-flip-inner">
        <span className="role-face role-back">
          <MoonMark size={30} />
          <span className="role-back-title">{pick(lang, 'Secret role', 'บทบาทลับ')}</span>
          <span className="role-back-hint">{hint}</span>
        </span>
        <span className="role-face role-front">
          {art ? (
            <img
              className="role-front-art"
              src={art}
              alt={pick(lang, `${roleName} role card`, `การ์ดบทบาท ${roleName}`)}
              width={300}
              height={406}
            />
          ) : (
            <span className="role-front-fallback" aria-hidden="true">
              <span className="role-fallback-glyph">{roleName.slice(0, 1)}</span>
              <span className="role-fallback-name">{roleName}</span>
              <span className="role-fallback-team">{teamLabel(roleDefinition(roleKey ?? '')?.team, lang)}</span>
            </span>
          )}
        </span>
      </span>
    </>
  );
}

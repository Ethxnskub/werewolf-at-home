import type { CSSProperties } from 'react';
import { roleDefinition } from '../../shared/roles';
import type { Language } from '../api';
import { pick, roleLabel } from '../i18n';
import { bySeat } from '../players';
import { TalkRing } from '../voice/speaking';
import { Seat } from './Avatar';
import { roleArt } from './RoleCard';
import { MoonMark } from './ui';
import { PlayerName } from './PlayerName';

export interface RevealedPlayer {
  id: string;
  name: string;
  username?: string | null;
  seatNo: number;
  alive: boolean;
  avatar?: string | null;
  roleKey: string;
  /** The card they were dealt, which is another one for a Cursed who was bitten or a Drunk who sobered up. */
  dealtKey?: string;
}

/** The last card turns over about this long after the first, in a small village and in a big one. */
const REVEAL_MS = 1800;
const LONGEST_STEP_MS = 160;

/** The end of every game: each player's card turns over, the winners first. */
export function RoleReveal({
  players,
  winnerIds,
  youId,
  lang,
  hold = false,
  className = 'pl-card',
  id
}: {
  players: RevealedPlayer[];
  winnerIds: readonly string[];
  youId?: string;
  lang: Language;
  /** Keeps the cards face down until the final death has been announced. */
  hold?: boolean;
  className?: string;
  /** To be found by, for the row of parts on top of the page. */
  id?: string;
}) {
  if (players.length === 0) return null;
  const seated = bySeat(players);
  const winners = seated.filter(({ id }) => winnerIds.includes(id));
  const others = seated.filter(({ id }) => !winnerIds.includes(id));
  const groups = [
    { won: true, title: pick(lang, 'Winners', 'ผู้ชนะ'), players: winners },
    // With nobody on the other side, one list needs no headings.
    { won: false, title: winners.length > 0 ? pick(lang, 'Everyone else', 'ผู้เล่นคนอื่น') : '', players: others }
  ].filter((group) => group.players.length > 0);
  const step = Math.min(LONGEST_STEP_MS, Math.round(REVEAL_MS / players.length));
  const heading = pick(lang, 'Who was who', 'ใครเป็นใคร');
  return (
    <section id={id}
      className={`${className} role-reveal-all`}
      data-hold={hold || undefined}
      aria-label={heading}
      style={{ '--step': `${step}ms` } as CSSProperties}
    >
      <h2>{heading}</h2>
      {groups.map((group) => (
        <div key={group.title} className="reveal-group" data-won={group.won || undefined}>
          {group.title && (
            <h3>
              {group.title} <span className="tabular">{group.players.length}</span>
            </h3>
          )}
          <ul className="reveal-grid">
            {group.players.map((player, index) => (
              <RevealCard
                key={player.id}
                player={player}
                you={player.id === youId}
                order={index + (group.won ? 0 : winners.length)}
                lang={lang}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function RevealCard({ player, you, order, lang }: { player: RevealedPlayer; you: boolean; order: number; lang: Language }) {
  const { id, name, username, alive, roleKey, dealtKey } = player;
  const small = roleArt(roleKey, 'small');
  const role = roleLabel(roleKey, lang);
  return (
    <li className="reveal-card" data-you={you || undefined} data-out={!alive || undefined} style={{ '--i': order } as CSSProperties}>
      <span className="reveal-art" aria-hidden="true">
        <span className="reveal-turn">
          <span className="reveal-back">
            <MoonMark size={26} />
          </span>
          <span className="reveal-front">
            {/* Under the picture, for as long as that takes to load. */}
            <span className="reveal-fallback">{role}</span>
            {small && <img src={small} srcSet={`${small} 168w, ${roleArt(roleKey)} 300w`} sizes="(max-width: 640px) 30vw, 130px" alt="" />}
          </span>
        </span>
        <Seat player={player} />
      </span>
      <span className="reveal-name"><PlayerName name={name} username={username} /></span>
      <span className="reveal-role" data-team={roleDefinition(roleKey)?.team}>
        {role}
      </span>
      {dealtKey && dealtKey !== roleKey && (
        <span className="reveal-note">{pick(lang, `was ${roleLabel(dealtKey, lang)}`, `เดิมคือ${roleLabel(dealtKey, lang)}`)}</span>
      )}
      {(you || !alive) && (
        <span className="reveal-note">
          {you && <strong>{pick(lang, 'You', 'คุณ')}</strong>}
          {you && !alive && ' · '}
          {!alive && pick(lang, 'Out', 'ออกจากเกม')}
        </span>
      )}
      <TalkRing id={id} />
    </li>
  );
}

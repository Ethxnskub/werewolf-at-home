import { useEffect, useState, type CSSProperties } from 'react';
import type { Language } from '../api';
import { prefersReducedMotion } from '../components/motion';
import { roleArt } from '../components/RoleCard';
import { pick } from '../i18n';

const TURN_MS = 3400;

/** What a moderator says in the night, in the order the roles wake. */
const CALLS: Array<{ role: string; en: string; th: string }> = [
  { role: 'cupid', en: 'Cupid, who falls in love?', th: 'กามเทพ ใครจะตกหลุมรัก?' },
  { role: 'werewolf', en: 'Werewolves, open your eyes.', th: 'มนุษย์หมาป่า ลืมตาขึ้น' },
  { role: 'seer', en: 'Seer, whom do you look into?', th: 'เทพพยากรณ์ จะส่องใคร?' },
  { role: 'bodyguard', en: 'Bodyguard, whom do you guard?', th: 'บอดี้การ์ด จะปกป้องใคร?' },
  { role: 'witch', en: 'Witch, will you heal or kill?', th: 'แม่มด จะช่วยหรือจะฆ่า?' }
];
const MIDDLE = (CALLS.length - 1) / 2;

/** A fan of cards that wake one after another. Only a picture of what this side of the game is about. */
export function NightCall({ lang }: { lang: Language }) {
  const [awake, setAwake] = useState(1);
  useEffect(() => {
    if (prefersReducedMotion()) return;
    const timer = window.setInterval(() => setAwake((turn) => (turn + 1) % CALLS.length), TURN_MS);
    return () => window.clearInterval(timer);
  }, []);
  const call = CALLS[awake]!;
  return (
    <div className="night-call" aria-hidden="true">
      <div className="night-call-fan">
        {CALLS.map(({ role }, index) => (
          <img
            key={role}
            src={roleArt(role)!}
            alt=""
            width={296}
            height={402}
            decoding="async"
            data-awake={index === awake || undefined}
            // The further from whoever is awake, the deeper a card lies.
            style={{ '--i': index - MIDDLE, '--d': Math.abs(index - MIDDLE), zIndex: CALLS.length - Math.abs(index - awake) } as CSSProperties}
          />
        ))}
      </div>
      <p key={call.role} className="night-call-line">
        {pick(lang, call.en, call.th)}
      </p>
    </div>
  );
}

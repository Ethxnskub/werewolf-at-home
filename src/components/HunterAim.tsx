import type { HunterShotView, Language } from '../api';
import { pick } from '../i18n';
import { roleArt } from './RoleCard';

/** The Hunter's card with a sight on it. */
export function HunterSight() {
  return (
    <span className="hunter-sight" aria-hidden="true">
      <img src={roleArt('hunter', 'small')!} alt="" />
      <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <circle cx="24" cy="24" r="14" />
        <path d="M24 4v10M24 34v10M4 24h10M34 24h10" />
      </svg>
    </span>
  );
}

/** Tells everyone else why the game has stopped. */
export function HunterAim({ shot, lang }: { shot: HunterShotView; lang: Language }) {
  const name = shot.hunterName;
  return (
    <section className="pl-card hunter-aim" role="status">
      <HunterSight />
      <div className="hunter-aim-copy">
        <h2 className="pl-title">{pick(lang, 'The Hunter is choosing whom to shoot', 'นายพรานกำลังเลือกว่าจะยิงใคร')}</h2>
        <p className="muted small">
          {name
            ? pick(lang, `${name} is the Hunter and may take one player along.`, `${name} คือนายพราน และยิงผู้เล่นได้หนึ่งคนก่อนจากไป`)
            : pick(lang, 'The Hunter is out and may take one player along.', 'นายพรานออกจากเกม และยิงผู้เล่นได้หนึ่งคนก่อนจากไป')}
        </p>
        <p className="pl-wait-line">
          <span className="wait-dot" aria-hidden="true" />
          <span>{pick(lang, 'The game waits for the shot.', 'เกมหยุดรอการยิง')}</span>
        </p>
      </div>
    </section>
  );
}

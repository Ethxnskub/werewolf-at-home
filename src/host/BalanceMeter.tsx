import type { CSSProperties } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { lineupBalance, type RoleCounts } from './lineups';

const FULL_TILT = 15;

function verdict(score: number, lang: Language): string {
  if (Math.abs(score) <= 2) return pick(lang, 'Well balanced', 'สมดุลดี');
  if (score > 0) {
    return score <= 6
      ? pick(lang, 'Slightly easier for the village', 'ฝ่ายชาวบ้านได้เปรียบเล็กน้อย')
      : pick(lang, 'Much easier for the village', 'ฝ่ายชาวบ้านได้เปรียบมาก');
  }
  return score >= -6
    ? pick(lang, 'Slightly harder for the village', 'ฝ่ายชาวบ้านเสียเปรียบเล็กน้อย')
    : pick(lang, 'Much harder for the village', 'ฝ่ายชาวบ้านเสียเปรียบมาก');
}

export function signed(value: number): string {
  return value > 0 ? `+${value}` : value < 0 ? `−${-value}` : '0';
}

/** Adds up the strength printed on every chosen role. Near zero is a fair game. */
export function BalanceMeter({ counts, lang }: { counts: RoleCounts; lang: Language }) {
  const score = lineupBalance(counts);
  if (score === null) return null;
  const tilt = Math.max(-FULL_TILT, Math.min(FULL_TILT, score));
  const text = verdict(score, lang);
  return (
    <div className="balance" data-fair={Math.abs(score) <= 2 || undefined}>
      <div className="balance-head">
        <span className="section-label">{pick(lang, 'Balance', 'ความสมดุล')}</span>
        <span role="status">
          {text} <strong className="tabular">({signed(score)})</strong>
        </span>
      </div>
      <div className="balance-track" aria-hidden="true">
        <span className="balance-rail" style={{ '--at': `${((tilt + FULL_TILT) / (2 * FULL_TILT)) * 100}%` } as CSSProperties}>
          <span className="balance-dot" />
        </span>
      </div>
      <div className="balance-ends small muted" aria-hidden="true">
        <span>{pick(lang, 'Favours the werewolves', 'หมาป่าได้เปรียบ')}</span>
        <span>{pick(lang, 'Favours the village', 'ชาวบ้านได้เปรียบ')}</span>
      </div>
    </div>
  );
}

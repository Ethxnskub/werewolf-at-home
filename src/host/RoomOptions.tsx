import type { GameSettings, Language } from '../api';
import { pick } from '../i18n';

/** The two choices a room is created with. They can be changed until the game starts. */
export function RoomOptions({
  options: { revealOnDeath, amuletOn },
  idPrefix,
  lang,
  onChange
}: {
  options: GameSettings;
  idPrefix: string;
  lang: Language;
  onChange: (change: Partial<GameSettings>) => void;
}) {
  return (
    <div className="settings-group">
      <label className="switch-row">
        <span className="switch-copy">
          <span id={`${idPrefix}-reveal`}>{pick(lang, 'Reveal role on death', 'เปิดเผยบทบาทเมื่อตาย')}</span>
          <small>
            {pick(lang, "Show a dead player's role to everyone.", 'แสดงบทบาทของผู้เล่นที่เสียชีวิตให้ทุกคนเห็น')}
          </small>
        </span>
        <span className="switch-control">
          <input
            type="checkbox"
            role="switch"
            aria-labelledby={`${idPrefix}-reveal`}
            checked={revealOnDeath}
            onChange={(event) => onChange({ revealOnDeath: event.target.checked })}
          />
          <span className="switch-ui" aria-hidden="true" />
        </span>
      </label>
      <label className="switch-row">
        <span className="switch-copy">
          <span id={`${idPrefix}-amulet`}>{pick(lang, 'Amulet of Protection', 'เครื่องรางคุ้มครอง')}</span>
          <small>
            {pick(
              lang,
              'One villager gets a charm that blocks a night kill once, and can pass it on at night.',
              'ชาวบ้าน 1 คนได้เครื่องรางกันการโจมตีกลางคืนได้ 1 ครั้ง และส่งต่อกลางคืนได้'
            )}
          </small>
        </span>
        <span className="switch-control">
          <input
            type="checkbox"
            role="switch"
            aria-labelledby={`${idPrefix}-amulet`}
            checked={amuletOn}
            onChange={(event) => onChange({ amuletOn: event.target.checked })}
          />
          <span className="switch-ui" aria-hidden="true" />
        </span>
      </label>
    </div>
  );
}

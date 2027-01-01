import type { CSSProperties } from 'react';
import type { AwardKey, AwardView, Language } from '../api';
import { pick } from '../i18n';
import { Icon, type IconName } from './ui';

export function awardTitle(key: AwardKey, lang: Language): string {
  switch (key) {
    case 'detective':
      return pick(lang, 'Best detective', 'นักสืบยอดเยี่ยม');
    case 'disguise':
      return pick(lang, 'Perfect disguise', 'พรางตัวเนียนที่สุด');
    case 'guardian':
      return pick(lang, 'Guardian angel', 'เทวดาผู้พิทักษ์');
    case 'suspect':
      return pick(lang, 'Prime suspect', 'ผู้ต้องสงสัยตลอดกาล');
    case 'accuser':
      return pick(lang, 'Finger-pointer', 'จอมชี้ตัว');
    case 'misled':
      return pick(lang, 'Led astray', 'โดนหลอกเต็ม ๆ');
    case 'lovers':
      return pick(lang, 'True love', 'รักแท้');
    case 'first_out':
      return pick(lang, 'First to fall', 'ออกก่อนใคร');
  }
}

function awardReason({ key, count }: AwardView, lang: Language): string {
  const times = count === 1 ? 'once' : `${count} times`;
  switch (key) {
    case 'detective':
      return pick(lang, `Voted against a real enemy ${times}`, `โหวตถูกตัวร้าย ${count} ครั้ง`);
    case 'disguise':
      return pick(lang, 'Never nominated, and still standing', 'ไม่เคยถูกเสนอชื่อ และอยู่รอดจนจบ');
    case 'guardian':
      return pick(lang, `Stopped an attack ${times}`, `หยุดการโจมตีได้ ${count} ครั้ง`);
    case 'suspect':
      return pick(lang, `Nominated ${times}`, `ถูกเสนอชื่อ ${count} ครั้ง`);
    case 'accuser':
      return pick(lang, `Nominated someone ${times}`, `เสนอชื่อคนอื่น ${count} ครั้ง`);
    case 'misled':
      return pick(lang, `Voted against an innocent ${times}`, `โหวตผิดตัว ${count} ครั้ง`);
    case 'lovers':
      return pick(lang, 'Both lovers made it to the end', 'คู่รักอยู่รอดด้วยกันจนจบเกม');
    case 'first_out':
      return pick(lang, 'The first to leave the game', 'ออกจากเกมเป็นคนแรก');
  }
}

/** What each of them looks like: a picture, and the colour of its rim. */
const MEDALS: Record<AwardKey, [icon: IconName, tone: string]> = {
  detective: ['search', 'blue'],
  disguise: ['mask', 'violet'],
  guardian: ['shield', 'green'],
  suspect: ['target', 'red'],
  accuser: ['horn', 'gold'],
  misled: ['compass', 'grey'],
  lovers: ['heart', 'rose'],
  first_out: ['ghost', 'grey']
};

/** After 21st.dev "Achievement badge" by @trophyso (id 12997): a medal for each, instead of one icon for all. */
export function Awards({
  awards,
  lang,
  nameOf,
  youId,
  className = 'pl-card',
  id
}: {
  awards: AwardView[];
  lang: Language;
  nameOf: (id: string) => string;
  /** Whoever is looking, as their own stand out. */
  youId?: string;
  className?: string;
  id?: string;
}) {
  if (awards.length === 0) return null;
  const heading = pick(lang, 'Awards', 'รางวัลประจำเกม');
  return (
    <section id={id} className={className} aria-label={heading}>
      <div className="panel-head">
        <h2>{heading}</h2>
      </div>
      <ul className="awards">
        {awards.map((award, index) => {
          const [icon, tone] = MEDALS[award.key];
          const yours = youId !== undefined && award.playerIds.includes(youId);
          return (
            <li key={award.key} className="award" data-tone={tone} data-you={yours || undefined} style={{ '--nth': index } as CSSProperties}>
              <span className="award-medal" aria-hidden="true">
                <Icon name={icon} size={26} />
              </span>
              <span className="award-title">{awardTitle(award.key, lang)}</span>
              <strong>
                {award.playerIds.map((id) => (
                  <span key={id} className="block">
                    {nameOf(id)}
                  </span>
                ))}
              </strong>
              <span className="small muted">{awardReason(award, lang)}</span>
              {yours && <span className="pill award-you">{pick(lang, 'You', 'คุณ')}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

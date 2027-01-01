import type { AwardKey, AwardView, Language } from '../api';
import { pick } from '../i18n';
import { Icon } from './ui';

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

export function Awards({
  awards,
  lang,
  nameOf,
  className = 'pl-card'
}: {
  awards: AwardView[];
  lang: Language;
  nameOf: (id: string) => string;
  className?: string;
}) {
  if (awards.length === 0) return null;
  const heading = pick(lang, 'Awards', 'รางวัลประจำเกม');
  return (
    <section className={className} aria-label={heading}>
      <div className="panel-head">
        <h2>{heading}</h2>
      </div>
      <ul className="awards">
        {awards.map((award) => (
          <li key={award.key} className="award">
            <span className="award-icon" aria-hidden="true">
              <Icon name="trophy" size={18} />
            </span>
            <span className="award-copy">
              <span className="small muted">{awardTitle(award.key, lang)}</span>
              <strong>{award.playerIds.map(nameOf).join(', ')}</strong>
              <span className="small muted">{awardReason(award, lang)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

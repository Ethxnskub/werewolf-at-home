import { roleDefinition } from '../../../shared/roles.js';
import type { StepKind } from '../types.js';

interface Text {
  en: string;
  th: string;
}

interface Night {
  round: number;
  packBlocked: boolean;
  packDouble: boolean;
}

/** What the moderator reads out. Roles without an entry use their description. */
const SCRIPTS: Partial<Record<StepKind, (night: Night) => Text>> = {
  pack: ({ round, packBlocked, packDouble }) => {
    if (round === 1) {
      return {
        en: 'Werewolves, open your eyes and see your pack. Do not choose a victim tonight.',
        th: 'มนุษย์หมาป่า ลืมตาขึ้นและมองดูฝูงของคุณ คืนนี้ยังไม่ต้องเลือกเหยื่อ',
      };
    }
    if (packBlocked) {
      return {
        en: 'Werewolves, open your eyes. The Diseased blocks your kill tonight. You may still choose, but it will fail.',
        th: 'มนุษย์หมาป่า ลืมตาขึ้น ผู้ป่วยติดเชื้อขัดขวางการสังหารคืนนี้ คุณยังเลือกได้แต่จะไม่สำเร็จ',
      };
    }
    if (packDouble) {
      return {
        en: 'Werewolves, open your eyes. The Wolf Cub is dead. Choose two victims tonight.',
        th: 'มนุษย์หมาป่า ลืมตาขึ้น ลูกมนุษย์หมาป่าตายแล้ว คืนนี้เลือกเหยื่อสองคน',
      };
    }
    return {
      en: 'Werewolves, open your eyes. Agree on one victim who is not in the pack.',
      th: 'มนุษย์หมาป่า ลืมตาขึ้น ตกลงเลือกเหยื่อหนึ่งคนที่ไม่ใช่ฝูงหมาป่า',
    };
  },
  vampire: ({ round }) =>
    round === 1
      ? {
          en: 'Vampires, open your eyes and see one another. Do not mark a victim tonight.',
          th: 'แวมไพร์ ลืมตาขึ้นและมองกันและกัน คืนนี้ยังไม่ต้องเลือกเหยื่อ',
        }
      : {
          en: 'Vampires, open your eyes. Mark one victim for the next day.',
          th: 'แวมไพร์ ลืมตาขึ้น เลือกเหยื่อหนึ่งคนสำหรับวันถัดไป',
        },
  amulet: () => ({
    en: 'Keeper of the Amulet, open your eyes. You may pass the Amulet to someone who has never held it.',
    th: 'ผู้ถือเครื่องราง ลืมตาขึ้น คุณสามารถส่งเครื่องรางให้คนที่ไม่เคยถือมาก่อนได้',
  }),
  troublemaker: () => ({
    en: 'Troublemaker, open your eyes. You may use your power once to cause two eliminations tomorrow.',
    th: 'ตัวป่วน ลืมตาขึ้น คุณสามารถใช้พลังได้หนึ่งครั้งเพื่อให้พรุ่งนี้มีการขับออกสองคน',
  }),
  ghost: ({ round }) =>
    round === 1
      ? {
          en: 'Ghost, show yourself. You pass away tonight. You will whisper letters on later nights.',
          th: 'พรายกระซิบ เผยตัวขึ้นมา คืนนี้คุณจะเสียชีวิต คืนถัดไปคุณจะได้กระซิบจดหมาย',
        }
      : {
          en: 'Ghost, whisper one message. Never include a name or initial.',
          th: 'พรายกระซิบ กระซิบข้อความหนึ่งครั้ง ห้ามมีชื่อหรืออักษรย่อ',
        },
  drunk: () => ({
    en: 'Drunk, your hidden role is revealed now. The moderator should note the new role.',
    th: 'ขี้เมา บทบาทลับของคุณถูกเปิดเผยแล้ว ผู้ดำเนินเกมควรบันทึกบทบาทใหม่',
  }),
};

/** Steps that wake a group, or someone for what they hold and not for their role. */
const LABELS: Partial<Record<StepKind, Text>> = {
  pack: { en: 'Werewolves', th: 'มนุษย์หมาป่า' },
  vampire: { en: 'Vampires', th: 'แวมไพร์' },
  amulet: { en: 'Amulet holder', th: 'ผู้ถือเครื่องราง' },
};

export function scriptFor(kind: StepKind, night: Night): Text {
  const script = SCRIPTS[kind]?.(night);
  if (script) return script;
  const role = roleDefinition(kind);
  return {
    en: role?.descriptionEn ?? 'Act according to your role.',
    th: role?.descriptionTh ?? 'ทำตามบทบาทของคุณ',
  };
}

export function labelFor(kind: StepKind): Text {
  const role = roleDefinition(kind);
  return LABELS[kind] ?? { en: role?.en ?? kind, th: role?.th ?? kind };
}

/** What the moderator reads in the night review. */
export const NOTES = {
  packBlocked: { en: 'The Diseased blocks all pack attacks tonight.', th: 'ผู้ป่วยติดเชื้อขัดขวางการโจมตีของฝูงหมาป่าในคืนนี้' },
  packBlockedNext: {
    en: 'The Diseased was killed by the pack. Their next attack is blocked.',
    th: 'ผู้ป่วยติดเชื้อถูกฝูงหมาป่าสังหาร การโจมตีครั้งถัดไปจะถูกขัดขวาง',
  },
  vampireVictim: {
    en: 'The vampire victim will die at the first seconded nomination tomorrow or at day end.',
    th: 'เหยื่อแวมไพร์จะตายเมื่อมีการเสนอชื่อที่มีผู้สนับสนุนในวันพรุ่งนี้ หรือเมื่อสิ้นสุดวัน',
  },
  silenced: (name: string) => ({ en: `${name} is silenced for the next day.`, th: `${name} ถูกปิดปากในวันพรุ่งนี้` }),
  sentAway: (name: string) => ({ en: `${name} is sent away for the day.`, th: `${name} ถูกส่งออกจากหมู่บ้านในวันนี้` }),
  twoEliminations: { en: 'The Troublemaker caused two eliminations tomorrow.', th: 'ตัวป่วนทำให้พรุ่งนี้มีการขับออกสองคน' },
  doppelganger: {
    en: 'Doppelgänger recorded. The target must not speak of it.',
    th: 'ภูตจำแลงบันทึกเป้าหมายแล้ว เป้าหมายต้องไม่พูดถึงเรื่องนี้',
  },
  lovers: (a: string, b: string) => ({ en: `Cupid linked ${a} and ${b} as lovers.`, th: `กามเทพเชื่อม ${a} และ ${b} เป็นคู่รัก` }),
  joinedCult: (name: string) => ({ en: `${name} joined the cult.`, th: `${name} เข้าร่วมลัทธิแล้ว` }),
  ghostLetter: (text: string) => ({ en: `Ghost letter: “${text}”`, th: `จดหมายจากพรายกระซิบ: “${text}”` }),
  ghostDies: { en: 'The Ghost dies on night one as the rules require.', th: 'พรายกระซิบตายในคืนแรกตามกฎ' },
} satisfies Record<string, Text | ((...args: string[]) => Text)>;

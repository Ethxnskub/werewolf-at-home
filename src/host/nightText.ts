import type { ModeratorNightActionView } from '../../shared/views';
import type { Language } from '../api';
import { pick } from '../i18n';

const CHOICES: Record<string, [string, string]> = {
  skip: ['did nothing', 'ไม่ได้ทำอะไร'],
  identify: ['saw the pack', 'เห็นพวกเดียวกันแล้ว'],
  heal: ['healed', 'รักษา'],
  kill: ['killed', 'สังหาร'],
  both: ['used both potions', 'ใช้ยาทั้งสองขวด'],
  use: ['used the power', 'ใช้พลังแล้ว'],
  convert: ['turned into a Werewolf', 'เปลี่ยนเป็นมนุษย์หมาป่า'],
  pass: ['passed the amulet', 'ส่งต่อเครื่องราง']
};

/** One night action as a sentence the moderator can read at a glance. */
export function nightActionText(
  action: ModeratorNightActionView,
  nameOf: (id: string) => string,
  lang: Language
): string {
  const targets =
    action.targetName ??
    (action.targetIds.length > 0 ? action.targetIds.map(nameOf).join(', ') : action.targetId ? nameOf(action.targetId) : '');
  const pair = action.choice ? CHOICES[action.choice] : undefined;
  const choice = pair ? pick(lang, pair[0], pair[1]) : action.choice ?? '';
  const what = [choice, targets && `→ ${targets}`].filter(Boolean).join(' ');
  return [`${action.actorName || nameOf(action.actorId)} ${what || pick(lang, 'did nothing', 'ไม่ได้ทำอะไร')}`, action.text && `“${action.text}”`]
    .filter(Boolean)
    .join(' · ');
}

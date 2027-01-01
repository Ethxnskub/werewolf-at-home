type RoleTeam = 'village' | 'wolf' | 'vampire' | 'solo';

type WakeRule =
  | 'never'
  | 'first_night'
  | 'later_nights'
  | 'first_and_later'
  | 'once'
  | 'on_death'
  | 'voting'
  | 'special';

export interface RoleDefinition {
  key: string;
  en: string;
  th: string;
  team: RoleTeam;
  wake: WakeRule;
  wakeNight?: number;
  value: number;
  maxCount: number;
  descriptionEn: string;
  descriptionTh: string;
}

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  { key: 'villager', en: 'Villager', th: 'ชาวบ้าน', team: 'village', wake: 'never', value: 1, maxCount: 20, descriptionEn: 'You have no power. Watch, talk and vote.', descriptionTh: 'คุณไม่มีพลังพิเศษ สังเกต พูดคุย และโหวต' },
  { key: 'seer', en: 'Seer', th: 'เทพพยากรณ์', team: 'village', wake: 'later_nights', value: 7, maxCount: 1, descriptionEn: 'Each night, learn whether one player is a Werewolf.', descriptionTh: 'ทุกคืน เลือกตรวจสอบว่าผู้เล่นหนึ่งคนเป็นมนุษย์หมาป่าหรือไม่' },
  { key: 'apprentice_seer', en: 'Apprentice Seer', th: 'ศิษย์เทพพยากรณ์', team: 'village', wake: 'special', value: 4, maxCount: 1, descriptionEn: 'You become the Seer when the Seer dies.', descriptionTh: 'คุณจะกลายเป็นเทพพยากรณ์เมื่อเทพพยากรณ์ตาย' },
  { key: 'aura_seer', en: 'Aura Seer', th: 'ญาณทิพย์', team: 'village', wake: 'later_nights', value: 3, maxCount: 1, descriptionEn: 'Learn whether a player is something other than a plain Villager or Werewolf.', descriptionTh: 'เรียนรู้ว่าผู้เล่นหนึ่งคนเป็นอย่างอื่นที่ไม่ใช่ชาวบ้านธรรมดาหรือมนุษย์หมาป่า' },
  { key: 'bodyguard', en: 'Bodyguard', th: 'บอดี้การ์ด', team: 'village', wake: 'later_nights', value: 3, maxCount: 1, descriptionEn: 'Block one night death. You may protect yourself, but never the same player twice in a row.', descriptionTh: 'ป้องกันการตายหนึ่งครั้งในคืนนี้ เลือกตัวเองได้ แต่เลือกคนเดิมสองคืนติดกันไม่ได้' },
  { key: 'witch', en: 'Witch', th: 'แม่มด', team: 'village', wake: 'later_nights', value: 4, maxCount: 1, descriptionEn: 'You have one heal and one kill for the whole game. You see the pack’s target.', descriptionTh: 'คุณมีส่วนรักษาและส่วนสังหารคนละหนึ่งครั้งตลอดเกม และจะเห็นเป้าหมายของฝูงหมาป่า' },
  { key: 'magician', en: 'Magician', th: 'นักมายากล', team: 'village', wake: 'later_nights', value: 4, maxCount: 1, descriptionEn: 'You have your own one-use heal and one-use kill.', descriptionTh: 'คุณมีส่วนรักษาและส่วนสังหารแบบใช้ครั้งเดียวของตัวเอง' },
  { key: 'hunter', en: 'Hunter', th: 'นายพราน', team: 'village', wake: 'on_death', value: 3, maxCount: 1, descriptionEn: 'When you die, you may shoot one player.', descriptionTh: 'เมื่อคุณตาย คุณสามารถเลือกยิงผู้เล่นหนึ่งคนได้' },
  { key: 'mayor', en: 'Mayor', th: 'นายกเทศมนตรี', team: 'village', wake: 'voting', value: 2, maxCount: 1, descriptionEn: 'Your vote counts twice.', descriptionTh: 'โหวตของคุณมีน้ำหนักสองเท่า' },
  { key: 'prince', en: 'Prince', th: 'เจ้าชาย', team: 'village', wake: 'special', value: 3, maxCount: 1, descriptionEn: 'You survive your first vote-out.', descriptionTh: 'คุณจะรอดพ้นการถูกโหวตให้ออกครั้งแรก' },
  { key: 'lycan', en: 'Lycan', th: 'ลูกครึ่งมนุษย์หมาป่า', team: 'village', wake: 'never', value: -1, maxCount: 1, descriptionEn: 'The Seer reads you as a Werewolf.', descriptionTh: 'เทพพยากรณ์จะอ่านคุณเป็นมนุษย์หมาป่า' },
  { key: 'cupid', en: 'Cupid', th: 'กามเทพ', team: 'village', wake: 'first_night', value: -3, maxCount: 1, descriptionEn: 'Link two lovers. If one dies, both die.', descriptionTh: 'เลือกคู่รักสองคน ถ้าคนหนึ่งตาย อีกคนจะตายตาม' },
  { key: 'mason', en: 'Mason', th: 'ภราดรแห่งเมสัน', team: 'village', wake: 'first_night', value: 2, maxCount: 3, descriptionEn: 'Masons see each other on the first night.', descriptionTh: 'ภราดรแห่งเมสันจะรู้จักกันในคืนแรก' },
  { key: 'priest', en: 'Priest', th: 'นักบวช', team: 'village', wake: 'once', value: 3, maxCount: 1, descriptionEn: 'Once, bless one player. The next attack on them at night fails. You may choose yourself.', descriptionTh: 'หนึ่งครั้ง อวยพรผู้เล่นหนึ่งคน การโจมตีครั้งถัดไปในตอนกลางคืนจะไม่สำเร็จ เลือกตัวเองได้' },
  { key: 'pi', en: 'P.I.', th: 'นักสืบเรื่องลี้ลับ', team: 'village', wake: 'once', value: 3, maxCount: 1, descriptionEn: 'Once, learn whether a player or either living neighbour is a Werewolf or Vampire.', descriptionTh: 'หนึ่งครั้ง เรียนรู้ว่าผู้เล่นหนึ่งคนหรือเพื่อนบ้านที่ยังมีชีวิตเป็นมนุษย์หมาป่าหรือแวมไพร์' },
  { key: 'tough_guy', en: 'Tough Guy', th: 'หนุ่มถึก', team: 'village', wake: 'never', value: 3, maxCount: 1, descriptionEn: 'A pack attack kills you one night later.', descriptionTh: 'การโจมตีของฝูงหมาป่าจะทำให้คุณตายในคืนถัดไป' },
  { key: 'diseased', en: 'Diseased', th: 'ผู้ป่วยติดเชื้อ', team: 'village', wake: 'on_death', value: 3, maxCount: 1, descriptionEn: 'If the pack kills you, they cannot kill the next night.', descriptionTh: 'ถ้าฝูงหมาป่าสังหารคุณ คืนถัดไปพวกเขาจะโจมตีไม่ได้' },
  { key: 'spellcaster', en: 'Spellcaster', th: 'จอมเวท', team: 'village', wake: 'later_nights', value: 1, maxCount: 1, descriptionEn: 'Each night, silence one player for the next day. You may choose yourself, but never the same player twice.', descriptionTh: 'ทุกคืน เลือกปิดปากผู้เล่นหนึ่งคนในวันถัดไป เลือกตัวเองได้ แต่ไม่เลือกคนเดิมซ้ำ' },
  { key: 'old_hag', en: 'Old Hag', th: 'แม่หมอ', team: 'village', wake: 'later_nights', value: 1, maxCount: 1, descriptionEn: 'Each night, send one player away for a day. You may choose yourself.', descriptionTh: 'ทุกคืน เลือกส่งผู้เล่นหนึ่งคนออกจากหมู่บ้านหนึ่งวัน เลือกตัวเองได้' },
  { key: 'troublemaker', en: 'Troublemaker', th: 'ตัวป่วน', team: 'village', wake: 'once', value: -3, maxCount: 1, descriptionEn: 'Once, cause two eliminations the next day.', descriptionTh: 'หนึ่งครั้ง ทำให้วันถัดไปมีการขับผู้เล่นออกสองคน' },
  { key: 'martyr', en: 'Martyr', th: 'ผู้เสียสละ', team: 'village', wake: 'special', value: 3, maxCount: 1, descriptionEn: 'Once, at a vote-out, you may die in place of the chosen player.', descriptionTh: 'หนึ่งครั้ง เมื่อมีการโหวตให้ออก คุณสามารถตายแทนผู้ถูกเลือกได้' },
  { key: 'old_man', en: 'Old Man', th: 'ชายชรา', team: 'village', wake: 'special', value: 0, maxCount: 1, descriptionEn: 'You die on the night after the number of living Werewolves plus one.', descriptionTh: 'คุณจะตายในคืนที่เท่ากับจำนวนมนุษย์หมาป่าที่ยังมีชีวิตบวกหนึ่ง' },
  { key: 'pacifist', en: 'Pacifist', th: 'ผู้รักสันติ', team: 'village', wake: 'voting', value: -1, maxCount: 1, descriptionEn: 'You may only vote live.', descriptionTh: 'คุณโหวตให้มีชีวิตอยู่ได้เท่านั้น' },
  { key: 'idiot', en: 'Village Idiot', th: 'ไอ้ทึ่ม', team: 'village', wake: 'voting', value: 2, maxCount: 1, descriptionEn: 'You may only vote die.', descriptionTh: 'คุณโหวตให้ตายได้เท่านั้น' },
  { key: 'ghost', en: 'Ghost', th: 'พรายกระซิบ', team: 'village', wake: 'special', value: 2, maxCount: 1, descriptionEn: 'You die on night one, then send one letter each night without names or initials.', descriptionTh: 'คุณจะตายในคืนแรก แล้วส่งจดหมายหนึ่งฉบับทุกคืนโดยห้ามระบุชื่อหรืออักษรย่อ' },
  { key: 'drunk', en: 'Drunk', th: 'ขี้เมา', team: 'village', wake: 'special', wakeNight: 3, value: 4, maxCount: 1, descriptionEn: 'You believe you are a Villager until night three, then gain a hidden role.', descriptionTh: 'คุณคิดว่าตัวเองเป็นชาวบ้านจนถึงคืนที่สาม จากนั้นจะได้บทบาทลับใหม่' },
  { key: 'doppelganger', en: 'Doppelgänger', th: 'ภูตจำแลง', team: 'village', wake: 'first_night', value: -2, maxCount: 1, descriptionEn: 'Pick a player. When they die, you take their role.', descriptionTh: 'เลือกผู้เล่นหนึ่งคน เมื่อเขาตาย คุณจะรับบทบาทของเขา' },
  { key: 'werewolf', en: 'Werewolf', th: 'มนุษย์หมาป่า', team: 'wolf', wake: 'later_nights', value: -6, maxCount: 20, descriptionEn: 'With the pack, choose one non-pack victim each night.', descriptionTh: 'ร่วมกับฝูงเลือกเหยื่อหนึ่งคนในแต่ละคืน' },
  { key: 'wolf_cub', en: 'Wolf Cub', th: 'ลูกมนุษย์หมาป่า', team: 'wolf', wake: 'later_nights', value: -8, maxCount: 1, descriptionEn: 'If you die, the pack attacks twice the next night.', descriptionTh: 'ถ้าคุณตาย ฝูงจะโจมตีได้สองครั้งในคืนถัดไป' },
  { key: 'lone_wolf', en: 'Lone Wolf', th: 'มนุษย์หมาป่าเดียวดาย', team: 'wolf', wake: 'later_nights', value: -5, maxCount: 1, descriptionEn: 'You win only as the last living Werewolf.', descriptionTh: 'คุณจะชนะก็ต่อเมื่อเป็นมนุษย์หมาป่าคนสุดท้ายที่ยังมีชีวิต' },
  { key: 'teenage_werewolf', en: 'Teenage Werewolf', th: 'มนุษย์หมาป่าวัยรุ่น', team: 'wolf', wake: 'later_nights', value: -4, maxCount: 1, descriptionEn: 'You must say “werewolf” each day. The moderator judges you.', descriptionTh: 'คุณต้องพูดคำว่า “werewolf” ทุกวัน โดยให้ผู้ดำเนินเกมตัดสิน' },
  { key: 'minion', en: 'Minion', th: 'สมุนรับใช้', team: 'wolf', wake: 'first_night', value: -6, maxCount: 1, descriptionEn: 'You see the pack. The pack does not see you.', descriptionTh: 'คุณจะเห็นฝูงหมาป่า แต่ฝูงจะไม่เห็นคุณ' },
  { key: 'sorcerer', en: 'Sorcerer', th: 'นางปีศาจ', team: 'wolf', wake: 'later_nights', value: -3, maxCount: 1, descriptionEn: 'Learn whether a player is the Seer or Mystic Seer.', descriptionTh: 'เรียนรู้ว่าผู้เล่นหนึ่งคนเป็นเทพพยากรณ์หรือเทพผู้รู้แจ้ง' },
  { key: 'cursed', en: 'Cursed', th: 'ผู้ต้องคำสาป', team: 'village', wake: 'special', value: -3, maxCount: 1, descriptionEn: 'You stay with the village until attacked, then join the attackers instead of dying.', descriptionTh: 'คุณอยู่กับหมู่บ้านจนกว่าจะถูกโจมตี แล้วจะเข้าร่วมฝ่ายโจมตีแทนการตาย' },
  { key: 'tanner', en: 'Tanner', th: 'ยาจก', team: 'solo', wake: 'never', value: -2, maxCount: 1, descriptionEn: 'You win only if the village votes you out, which ends the game at once. Die in any other way and you lose.', descriptionTh: 'คุณชนะก็ต่อเมื่อหมู่บ้านโหวตคุณออกเท่านั้น และเกมจะจบทันที หากตายด้วยวิธีอื่น คุณแพ้' },
  { key: 'hoodlum', en: 'Hoodlum', th: 'อันธพาล', team: 'solo', wake: 'first_night', value: 0, maxCount: 1, descriptionEn: 'Pick two players. You win if both are dead and you are alive at the end.', descriptionTh: 'เลือกผู้เล่นสองคน คุณชนะถ้าทั้งสองตายและคุณยังมีชีวิตอยู่เมื่อจบเกม' },
  { key: 'cult_leader', en: 'Cult Leader', th: 'เจ้าลัทธิ', team: 'solo', wake: 'later_nights', value: 1, maxCount: 1, descriptionEn: 'Each night, add one player to the cult. Win when every living player is in it.', descriptionTh: 'ทุกคืน เพิ่มผู้เล่นหนึ่งคนเข้าลัทธิ ชนะเมื่อผู้เล่นที่ยังมีชีวิตทุกคนอยู่ในลัทธิ' },
  { key: 'vampire', en: 'Vampire', th: 'แวมไพร์', team: 'vampire', wake: 'later_nights', value: -7, maxCount: 20, descriptionEn: 'With other Vampires, mark a victim. Pack attacks cannot kill Vampires.', descriptionTh: 'ร่วมกับแวมไพร์คนอื่นเลือกเหยื่อ การโจมตีของฝูงหมาป่าไม่สามารถสังหารแวมไพร์ได้' },
  { key: 'huntress', en: 'Huntress', th: 'พรานหญิง', team: 'village', wake: 'once', value: 3, maxCount: 1, descriptionEn: 'Once, kill one player at night.', descriptionTh: 'หนึ่งครั้ง สังหารผู้เล่นหนึ่งคนในเวลากลางคืน' },
  { key: 'mad_bomber', en: 'Mad Bomber', th: 'มือระเบิดพลีชีพ', team: 'village', wake: 'on_death', value: -2, maxCount: 1, descriptionEn: 'When you die, the nearest living player on each side also dies.', descriptionTh: 'เมื่อคุณตาย ผู้เล่นที่ยังมีชีวิตที่อยู่ใกล้ที่สุดด้านซ้ายและขวาจะตายด้วย' },
  { key: 'revealer', en: 'Revealer', th: 'ผู้เผยตัวตน', team: 'village', wake: 'later_nights', value: 4, maxCount: 1, descriptionEn: 'Each night, point at one player. A Werewolf dies; otherwise you die.', descriptionTh: 'ทุกคืน เลือกชี้ผู้เล่นหนึ่งคน ถ้าเป็นมนุษย์หมาป่า เขาจะตาย ถ้าไม่ใช่ คุณจะตาย' },
  { key: 'mystic_seer', en: 'Mystic Seer', th: 'เทพผู้รู้แจ้ง', team: 'village', wake: 'later_nights', value: 9, maxCount: 1, descriptionEn: 'Learn a player’s exact current role.', descriptionTh: 'เรียนรู้บทบาทปัจจุบันที่แท้จริงของผู้เล่นหนึ่งคน' },
  { key: 'mentalist', en: 'Mentalist', th: 'นักสะกดจิต', team: 'village', wake: 'later_nights', value: 6, maxCount: 1, descriptionEn: 'Pick two players and learn whether they are on the same team.', descriptionTh: 'เลือกผู้เล่นสองคน และเรียนรู้ว่าทั้งสองอยู่ฝ่ายเดียวกันหรือไม่' },
  { key: 'alpha_wolf', en: 'Alpha Wolf', th: 'มนุษย์หมาป่าจ่าฝูง', team: 'wolf', wake: 'later_nights', value: -9, maxCount: 1, descriptionEn: 'Once, on the night after a Werewolf dies by day, turn the pack’s target into a Werewolf.', descriptionTh: 'หนึ่งครั้ง ในคืนหลังมนุษย์หมาป่าถูกโหวตตาย เปลี่ยนเหยื่อของฝูงให้เป็นมนุษย์หมาป่า' }
];

const ROLE_MAP = new Map(ROLE_DEFINITIONS.map((role) => [role.key, role]));

export function roleDefinition(key: string): RoleDefinition | undefined {
  return ROLE_MAP.get(key);
}

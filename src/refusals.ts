import type { Language } from './api';

const TRY_AGAIN = 'คำขอไม่ถูกต้อง ลองอีกครั้ง';

/** Why the server refused something. It answers in English; this is the same in Thai. */
const THAI: Record<string, string> = {
  // At night
  'It is not night.': 'ตอนนี้ไม่ใช่กลางคืน',
  'There is no active night step.': 'ตอนนี้ไม่มีบทบาทที่ถูกเรียก',
  'You are not awake for this step.': 'ตอนนี้ยังไม่ถึงตาคุณ',
  'You already acted this step.': 'คุณเลือกไปแล้ว',
  'Choose a living player.': 'เลือกผู้เล่นที่ยังมีชีวิต',
  'Choose a living player or skip.': 'เลือกผู้เล่นที่ยังมีชีวิต หรือกดข้าม',
  'Choose a legal living player.': 'เลือกผู้เล่นคนนี้ไม่ได้ ลองเลือกคนอื่น',
  'Choose legal living players.': 'เลือกผู้เล่นเหล่านี้ไม่ได้ ลองเลือกคนอื่น',
  'Choose two different players.': 'เลือกผู้เล่นสองคนที่ไม่ซ้ำกัน',
  'Choose a legal heal target.': 'รักษาผู้เล่นคนนี้ไม่ได้',
  'Choose heal, kill or skip.': 'เลือกรักษา สังหาร หรือข้าม',
  'There is no pack target to heal tonight.': 'คืนนี้ไม่มีเหยื่อของฝูงหมาป่าให้รักษา',
  'The Witch has already used her heal.': 'แม่มดใช้ยารักษาไปแล้ว',
  'The Witch has already used her kill.': 'แม่มดใช้ยาพิษไปแล้ว',
  'The Magician has already used the heal.': 'นักมายากลใช้พลังรักษาไปแล้ว',
  'The Magician has already used the kill.': 'นักมายากลใช้พลังสังหารไปแล้ว',
  'The pack cannot choose a pack member.': 'ฝูงหมาป่าเลือกพวกเดียวกันไม่ได้',
  'The Alpha Wolf cannot convert tonight.': 'คืนนี้มนุษย์หมาป่าจ่าฝูงเปลี่ยนเหยื่อไม่ได้',
  'Write a short message first.': 'เขียนข้อความสั้น ๆ ก่อน',
  'Keep the message under 140 characters.': 'ข้อความต้องไม่เกิน 140 ตัวอักษร',
  'Do not include a player initial.': 'ห้ามใช้ตัวอักษรย่อชื่อผู้เล่น',
  'Night review is not open.': 'ยังไม่ถึงช่วงตรวจสอบกลางคืน',
  'No night review is ready.': 'ยังไม่ถึงช่วงตรวจสอบกลางคืน',
  'This game runs by itself.': 'เกมนี้ดำเนินเอง',
  'Your seat stays in the game.': 'ที่นั่งของคุณยังอยู่ในเกม',
  // By day
  'Day is not active.': 'ตอนนี้ไม่ใช่กลางวัน',
  'The day is not open.': 'ตอนนี้ไม่ใช่กลางวัน',
  'Nominations only happen during the day.': 'เสนอชื่อได้เฉพาะตอนกลางวัน',
  'A nomination is already open.': 'มีการเสนอชื่ออยู่แล้ว',
  'You cannot nominate right now.': 'ตอนนี้คุณเสนอชื่อไม่ได้',
  'Wait a few seconds before you nominate again.': 'รอสักครู่ก่อนเสนอชื่ออีกครั้ง',
  'You cannot nominate yourself.': 'เสนอชื่อตัวเองไม่ได้',
  'That player is already out.': 'ผู้เล่นคนนี้ออกจากเกมแล้ว',
  'That player is away today.': 'วันนี้ผู้เล่นคนนี้ถูกส่งตัวออกไป',
  'There is no nomination to second.': 'ไม่มีการเสนอชื่อให้รับรอง',
  'This nomination is no longer open.': 'การเสนอชื่อนี้ปิดแล้ว',
  'You cannot second right now.': 'ตอนนี้คุณรับรองไม่ได้',
  'The nominator cannot second their own nomination.': 'ผู้เสนอชื่อรับรองเองไม่ได้',
  'The nominee cannot second their own nomination.': 'ผู้ถูกเสนอชื่อรับรองตัวเองไม่ได้',
  'Voting is not open.': 'ตอนนี้ยังไม่เปิดโหวต',
  'This vote is already closed.': 'ปิดโหวตแล้ว',
  'You cannot vote right now.': 'ตอนนี้คุณโหวตไม่ได้',
  'Choose live or die.': 'เลือกให้อยู่หรือให้ตาย',
  'The Pacifist may only vote live.': 'ผู้รักสันติโหวตให้อยู่ได้เท่านั้น',
  'The Village Idiot may only vote die.': 'ไอ้ทึ่มโหวตให้ตายได้เท่านั้น',
  'You cannot take this death.': 'คุณตายแทนคนนี้ไม่ได้',
  'No living Martyr can take this death.': 'ไม่มีผู้เสียสละที่ตายแทนได้',
  'Finish the nomination first.': 'รอให้การเสนอชื่อจบก่อน',
  'The Teenage Werewolf is judged during the day.': 'ตัดสินมนุษย์หมาป่าวัยรุ่นได้เฉพาะตอนกลางวัน',
  'That player is not the Teenage Werewolf.': 'ผู้เล่นคนนี้ไม่ใช่มนุษย์หมาป่าวัยรุ่น',
  'Already judged this round.': 'รอบนี้ตัดสินไปแล้ว',
  // The Hunter
  'Wait for the Hunter’s shot first.': 'รอให้นายพรานยิงก่อน',
  'There is no Hunter shot waiting.': 'ตอนนี้ไม่มีนายพรานรอยิง',
  'You cannot shoot right now.': 'ตอนนี้คุณยิงไม่ได้',
  'Choose a living target.': 'เลือกเป้าหมายที่ยังมีชีวิต',
  'Unknown Hunter.': 'ไม่พบนายพราน',
  'Only the Hunter or moderator can do that.': 'มีเพียงนายพรานหรือผู้ดำเนินเกมที่ทำได้',
  // Around the game
  'A game needs between 5 and 20 players.': 'เกมต้องมีผู้เล่น 5 ถึง 20 คน',
  'Role counts are required.': 'เลือกบทบาทก่อน',
  'Role counts must be whole numbers.': 'จำนวนบทบาทต้องเป็นจำนวนเต็ม',
  'This game has already started.': 'เกมเริ่มไปแล้ว',
  'The game has not ended yet.': 'เกมยังไม่จบ',
  'The game has ended.': 'เกมจบแล้ว',
  'The game is not dealing.': 'ตอนนี้ไม่ใช่ช่วงแจกบทบาท',
  'There is no active game.': 'ยังไม่มีเกมที่กำลังเล่น',
  'You are not part of this game.': 'คุณไม่ได้อยู่ในเกมนี้',
  'That player is already alive.': 'ผู้เล่นคนนี้ยังมีชีวิตอยู่แล้ว',
  'Settings can only be changed between games.': 'เปลี่ยนการตั้งค่าได้เฉพาะระหว่างเกม',
  'Players can only be reordered in the lobby.': 'จัดลำดับที่นั่งได้เฉพาะในห้องรอ',
  'That history point is gone.': 'จุดย้อนกลับนี้ไม่มีแล้ว',
  'Nothing to undo': 'ไม่มีอะไรให้ย้อนกลับ',
  'Choose a history point.': 'เลือกจุดที่จะย้อนกลับ',
  'Player not found.': 'ไม่พบผู้เล่นคนนี้',
  'Unknown player.': 'ไม่พบผู้เล่นคนนี้',
  'Spectator not found.': 'ไม่พบผู้ชมคนนี้',
  'Room not found.': 'ไม่พบห้องนี้',
  'Reconnect request not found.': 'ไม่พบคำขอนี้',
  'This request has already been decided.': 'คำขอนี้ตัดสินไปแล้ว',
  'Write a name first.': 'กรอกชื่อก่อน',
  'Names can only be changed in the lobby.': 'เปลี่ยนชื่อได้เฉพาะในห้องรอ',
  'Someone here already has that name.': 'มีคนในห้องใช้ชื่อนี้แล้ว',
  'Players can only be added in the lobby.': 'เพิ่มผู้เล่นได้เฉพาะในห้องรอ',
  'There is no free seat.': 'ไม่มีที่นั่งว่าง',
  'That player is here again.': 'ผู้เล่นคนนั้นกลับมาออนไลน์แล้ว',
  'You cannot write to them right now.': 'ตอนนี้คุณส่งข้อความถึงกลุ่มนี้ไม่ได้',
  'Too many messages at once. Wait a few seconds.': 'ส่งข้อความถี่เกินไป รอสักครู่',
  'Voice chat is not set up on this server.': 'เซิร์ฟเวอร์นี้ยังไม่ได้เปิดใช้แชทเสียง',
  'Only the moderator can do that.': 'มีเพียงผู้ดำเนินเกมที่ทำได้',
  'Only a player can do that.': 'มีเพียงผู้เล่นที่ทำได้',
  'Not authenticated.': 'เข้าห้องใหม่อีกครั้ง',
  'Authentication required.': 'เข้าห้องใหม่อีกครั้ง',
  'Something went wrong. Try again.': 'เกิดข้อผิดพลาด ลองอีกครั้ง',
  // Only a broken request gets these
  'Unknown action.': TRY_AGAIN,
  'Unknown role.': TRY_AGAIN,
  'Unknown winner.': TRY_AGAIN,
  'Unknown override action.': TRY_AGAIN,
  'Action rejected.': TRY_AGAIN,
  'Offer rejected.': TRY_AGAIN,
  'Vote rejected.': TRY_AGAIN,
  'A nominee is required.': TRY_AGAIN,
  'A paused value is required.': TRY_AGAIN,
  'A player is required.': TRY_AGAIN,
  'A positive duration is required.': TRY_AGAIN,
  'A request id is required.': TRY_AGAIN,
  'A role is required.': TRY_AGAIN,
  'A winner is required.': TRY_AGAIN,
  'An override action is required.': TRY_AGAIN,
  'Invalid death list.': TRY_AGAIN,
  'Invalid player order.': TRY_AGAIN,
  'Invalid target.': TRY_AGAIN,
  'Invalid targets.': TRY_AGAIN
};

/** The ones that name someone or count something. */
const THAI_PATTERNS: Array<[RegExp, string]> = [
  [/^Do not include the name (.+)\.$/, 'ห้ามใช้ชื่อ $1'],
  [/^Choose at most (\d+) victims?\.$/, 'เลือกเหยื่อได้ไม่เกิน $1 คน'],
  [/^Write 1 to (\d+) characters\.$/, 'เขียนได้ 1 ถึง $1 ตัวอักษร'],
  [/^Role total \((\d+)\) must equal the number of players \((\d+)\)\.$/, 'บทบาทมี $1 ใบ แต่มีผู้เล่น $2 คน'],
  [/^(.+) can appear at most (\d+) times?\.$/, '$1 มีได้ไม่เกิน $2 ใบ'],
  [/^Unknown role: .+$/, TRY_AGAIN]
];

export function thaiRefusal(message: string): string | undefined {
  if (Object.hasOwn(THAI, message)) return THAI[message];
  const pattern = THAI_PATTERNS.find(([test]) => test.test(message));
  return pattern && message.replace(...pattern);
}

export function refusalText(message: string, lang: Language): string {
  return (lang === 'th' && thaiRefusal(message)) || message;
}

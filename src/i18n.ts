import { roleDefinition } from '../shared/roles';
import type { Language, Phase, VoteResultView } from './api';

export function pick(lang: Language, en: string, th: string): string {
  return lang === 'th' ? th : en;
}

export function teamLabel(team: string | null | undefined, lang: Language): string {
  if (team === 'wolf') return pick(lang, 'Werewolves', 'มนุษย์หมาป่า');
  if (team === 'vampire') return pick(lang, 'Vampires', 'แวมไพร์');
  if (team === 'solo') return pick(lang, 'Solo', 'ฝ่ายเดี่ยว');
  return pick(lang, 'Village', 'ฝ่ายชาวบ้าน');
}

export function winnerLabel(winner: string | null | undefined, lang: Language): string {
  switch (winner) {
    case 'village':
      return pick(lang, 'The village wins', 'ฝ่ายชาวบ้านชนะ');
    case 'wolves':
    case 'wolf':
      return pick(lang, 'The werewolves win', 'มนุษย์หมาป่าชนะ');
    case 'vampires':
    case 'vampire':
      return pick(lang, 'The vampires win', 'แวมไพร์ชนะ');
    case 'tanner':
      return pick(lang, 'The Tanner wins', 'ยาจกชนะ');
    case 'lovers':
      return pick(lang, 'The lovers win', 'คู่รักชนะ');
    case 'cult':
      return pick(lang, 'The cult wins', 'ลัทธิชนะ');
    case 'lone_wolf':
      return pick(lang, 'The Lone Wolf wins', 'มนุษย์หมาป่าเดียวดายชนะ');
    case 'hoodlum':
      return pick(lang, 'The Hoodlum wins', 'อันธพาลชนะ');
    case 'solo':
      return pick(lang, 'A solo role wins', 'ฝ่ายเดี่ยวชนะ');
    case 'draw':
      return pick(lang, 'Nobody wins', 'ไม่มีผู้ชนะ');
    default:
      return pick(lang, 'Game over', 'จบเกม');
  }
}

export function phaseWord(phase: Phase | string | undefined, lang: Language): string {
  switch (phase) {
    case 'DEALING':
      return pick(lang, 'Deal roles', 'แจกบทบาท');
    case 'NIGHT':
      return pick(lang, 'Night', 'คืน');
    case 'DAWN_REVIEW':
      return pick(lang, 'Dawn', 'รุ่งอรุณ');
    case 'DAY':
      return pick(lang, 'Day', 'กลางวัน');
    case 'VOTING':
      return pick(lang, 'Vote', 'ลงคะแนน');
    case 'ENDED':
      return pick(lang, 'Game over', 'จบเกม');
    default:
      return pick(lang, 'Lobby', 'ห้องรอ');
  }
}

export function nominationStatusLabel(status: string | undefined, lang: Language): string {
  switch (status) {
    case 'nominated':
      return pick(lang, 'Needs a second', 'รอผู้รับรอง');
    case 'seconded':
      return pick(lang, 'Seconded', 'มีผู้รับรองแล้ว');
    case 'voting':
      return pick(lang, 'Voting', 'กำลังโหวต');
    case 'passed':
      return pick(lang, 'Passed', 'ผ่าน');
    case 'eliminated':
      return pick(lang, 'Voted out', 'ถูกโหวตออก');
    case 'failed':
      return pick(lang, 'Failed', 'ไม่ผ่าน');
    default:
      return status ?? '';
  }
}

export function phaseBannerText(phase: string | undefined, lang: Language): string {
  switch (phase) {
    case 'LOBBY':
      return pick(lang, 'Back to the lobby', 'กลับมาที่ห้องรอแล้ว');
    case 'NIGHT':
      return pick(lang, 'Night falls', 'ยามราตรีมาเยือน');
    case 'DAWN_REVIEW':
      return pick(lang, 'Night is over. Dawn breaks', 'จบกลางคืนแล้ว รุ่งอรุณมาเยือน');
    case 'DAY':
      return pick(lang, 'Day breaks', 'ฟ้าสว่างแล้ว');
    case 'VOTING':
      return pick(lang, 'The vote begins', 'เริ่มการโหวต');
    case 'ENDED':
      return pick(lang, 'Game over', 'จบเกม');
    default:
      return '';
  }
}

/** What someone tried to do, for when it did not work. */
const ACTION_LABELS: Record<string, [string, string]> = {
  'chat.send': ['Send your message', 'ส่งข้อความ'],
  'night.action': ['Submit your night choice', 'ส่งตัวเลือกกลางคืน'],
  'player.rename': ['Change your name', 'เปลี่ยนชื่อ'],
  'player.ready': ['Mark your role as seen', 'ยืนยันว่าดูบทบาทแล้ว'],
  'nomination.make': ['Nominate a player', 'เสนอชื่อผู้เล่น'],
  'nomination.second': ['Second the nomination', 'รับรองการเสนอชื่อ'],
  'vote.cast': ['Cast your vote', 'ลงคะแนนโหวต'],
  'hunter.shoot': ['Take the Hunter shot', 'ยิงของนายพราน'],
  'game.beginNight': ['Start the night', 'เริ่มกลางคืน'],
  'night.next': ['Advance the night', 'ไปขั้นตอนกลางคืนถัดไป'],
  'night.confirm': ['Confirm the dawn', 'ยืนยันรุ่งอรุณ'],
  'day.voteEnd': ['Vote to end the day', 'โหวตจบกลางวัน'],
  'day.extend': ['Extend the day timer', 'ขยายเวลากลางวัน'],
  'vote.resolve': ['Resolve the vote', 'สรุปผลโหวต'],
  'vote.sacrifice': ['Take their place', 'ตายแทน'],
  'day.end': ['End the day', 'จบกลางวัน'],
  'day.pause': ['Pause the day', 'หยุดเวลากลางวัน'],
  'night.setDeaths': ['Save the deaths', 'บันทึกผู้เสียชีวิต'],
  'history.restore': ['Go back', 'ย้อนกลับ'],
  'settings.update': ['Change the settings', 'เปลี่ยนการตั้งค่า'],
  'game.start': ['Start the game', 'เริ่มเกม'],
  'reconnect.decide': ['Answer the request', 'ตอบคำขอ'],
  'room.leave': ['Close the room', 'ปิดห้อง'],
  'player.nudge': ['Remind the player', 'เตือนผู้เล่น'],
  'player.kick': ['Kick player', 'เตะผู้เล่นออก'],
  'lobby.reorder': ['Reorder players', 'จัดลำดับผู้เล่น'],
  'moderator.override': ['Apply moderator override', 'ใช้คำสั่งผู้ดำเนินเกม'],
  'game.playAgain': ['Start a new game', 'เริ่มเกมใหม่'],
  'game.toLobby': ['Go back to the lobby', 'กลับห้องรอ'],
  'spectator.seat': ['Give a seat', 'ให้ที่นั่ง'],
  'voice.toggle': ['Change voice chat', 'เปลี่ยนการตั้งค่าแชทเสียง'],
  'voice.mute': ['Change a microphone', 'เปลี่ยนการตั้งค่าไมค์'],
  'spectator.decide': ['Update spectator', 'อัปเดตผู้ชม']
};

export function actionLabel(event: string, lang: Language): string {
  const pair = ACTION_LABELS[event];
  return pair ? pick(lang, pair[0], pair[1]) : pick(lang, 'Send action', 'ส่งคำสั่ง');
}

/** The name of a role. Keys without one are shown as they are. */
export function roleLabel(roleKey: string, lang: Language): string {
  return roleDefinition(roleKey)?.[lang] ?? roleKey;
}

/** How the latest vote of the day ended. */
export function lastVoteText(result: VoteResultView, nameOf: (id: string) => string, lang: Language): string {
  const outcome = result.eliminated
    ? `${nameOf(result.nomineeId)} ${pick(lang, 'was voted out', 'ถูกโหวตให้ออก')}`
    : result.princeSurvived
      ? pick(lang, 'The Prince survived', 'เจ้าชายรอดชีวิต')
      : pick(lang, 'No one was removed', 'ไม่มีใครถูกขับออก');
  return `${pick(lang, 'Last vote', 'ผลโหวตล่าสุด')}: ${outcome}`;
}

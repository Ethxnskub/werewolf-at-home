import type { LogEntry, Phase } from './api';

export type Language = 'en' | 'th';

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
      return pick(lang, 'Lobby', 'ล็อบบี้');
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

const ACTION_LABELS: Record<string, [string, string]> = {
  'night.action': ['Submit your night choice', 'ส่งตัวเลือกกลางคืน'],
  'player.ready': ['Mark your role as seen', 'ยืนยันว่าดูบทบาทแล้ว'],
  'nomination.make': ['Nominate a player', 'เสนอชื่อผู้เล่น'],
  'nomination.second': ['Second the nomination', 'รับรองการเสนอชื่อ'],
  'vote.cast': ['Cast your vote', 'ลงคะแนนโหวต'],
  'hunter.shoot': ['Take the Hunter shot', 'ยิงของนายพราน'],
  'game.beginNight': ['Start the night', 'เริ่มกลางคืน'],
  'night.next': ['Advance the night', 'ไปขั้นตอนกลางคืนถัดไป'],
  'night.confirm': ['Confirm the dawn', 'ยืนยันรุ่งอรุณ'],
  'night.review': ['Reveal the night review', 'เปิดสรุปกลางคืน'],
  'day.begin': ['Open the day', 'เริ่มกลางวัน'],
  'day.second': ['Open the second day', 'เริ่มกลางวันที่สอง'],
  'day.extend': ['Extend the day timer', 'ขยายเวลากลางวัน'],
  'vote.resolve': ['Resolve the vote', 'สรุปผลโหวต'],
  'player.kick': ['Kick player', 'เตะผู้เล่นออก'],
  'lobby.reorder': ['Reorder players', 'จัดลำดับผู้เล่น'],
  'lobby.start': ['Start the game', 'เริ่มเกม'],
  'lobby.settings': ['Update room settings', 'อัปเดตการตั้งค่าห้อง'],
  'lobby.roleCounts': ['Update role counts', 'อัปเดตจำนวนบทบาท'],
  'moderator.nightAction': ['Submit step action', 'ส่งการกระทำของขั้นตอน'],
  'moderator.override': ['Apply moderator override', 'ใช้คำสั่งผู้ดำเนินเกม'],
  'moderator.pause': ['Update timer', 'อัปเดตตัวจับเวลา'],
  'moderator.reconnect': ['Approve reconnect', 'อนุมัติการเชื่อมต่อใหม่'],
  'moderator.rejectReconnect': ['Deny reconnect', 'ปฏิเสธการเชื่อมต่อใหม่'],
  'game.playAgain': ['Start a new game', 'เริ่มเกมใหม่'],
  'reconnect.request': ['Request reconnect', 'ขอเชื่อมต่อใหม่']
};

export function actionLabel(event: string, lang: Language): string {
  const pair = ACTION_LABELS[event];
  return pair ? pick(lang, pair[0], pair[1]) : pick(lang, 'Send action', 'ส่งคำสั่ง');
}

const EVENT_LABELS: Record<string, [string, string]> = {
  'night.begin': ['Night begins', 'เริ่มกลางคืน'],
  'night.action': ['Night action recorded', 'บันทึกการกระทำกลางคืน'],
  'night.review': ['Night review opened', 'เปิดสรุปกลางคืน'],
  'night.review.edit': ['Night deaths adjusted', 'ปรับรายชื่อผู้เสียชีวิตกลางคืน'],
  'night.confirm': ['Dawn confirmed', 'ยืนยันรุ่งอรุณแล้ว'],
  'day.begin': ['Day begins', 'เริ่มกลางวัน'],
  'day.second': ['Second day opened', 'เปิดกลางวันที่สอง'],
  'day.extend': ['Day timer extended', 'ขยายเวลากลางวัน'],
  'nomination.make': ['Nomination', 'การเสนอชื่อ'],
  'nomination.second': ['Nomination seconded', 'รับรองการเสนอชื่อ'],
  'vote.cast': ['Vote cast', 'ลงคะแนน'],
  'vote.result': ['Vote counted', 'นับคะแนนแล้ว'],
  'vote.eliminated': ['Player voted out', 'ผู้เล่นถูกโหวตให้ออก'],
  'vote.failed': ['Vote failed', 'การโหวตไม่ผ่าน'],
  'player.died': ['Player died', 'ผู้เล่นเสียชีวิต'],
  'hunter.shot': ['Hunter fired', 'นายพรานยิง'],
  'hunter.skip': ['Hunter held fire', 'นายพรานไม่ยิง'],
  'moderator.kick': ['Player kicked', 'เตะผู้เล่นออก'],
  'moderator.kill': ['Moderator kill', 'ผู้ดำเนินเกมสังหาร'],
  'teenage.judge': ['Teenage Werewolf judged', 'ตัดสินวัยรุ่นมนุษย์หมาป่า'],
  'moderator.revive': ['Moderator revive', 'ผู้ดำเนินเกมชุบชีวิต'],
  'moderator.role': ['Role changed by moderator', 'ผู้ดำเนินเกมเปลี่ยนบทบาท'],
  'role.change': ['Role changed', 'เปลี่ยนบทบาท'],
  'game.dealt': ['Roles dealt', 'แจกบทบาทแล้ว'],
  'game.ended': ['Game ended', 'จบเกม'],
  'winner.extra': ['Extra winner', 'ผู้ชนะเพิ่มเติม'],
  'prince.survive': ['The Prince survived', 'เจ้าชายรอดชีวิต'],
  'vampire.kill': ['Vampire attack', 'แวมไพร์โจมตี'],
  'lover.chain': ['Lover heartbreak', 'คู่รักเสียใจจนเสียชีวิต'],
  'bomber.chain': ['Bomber blast', 'ระเบิดของมือวางระเบิด'],
  'martyr.saved': ['Martyr saved a life', 'ผู้พลีชีพช่วยชีวิต'],
  'amulet.destroyed': ['Amulet destroyed', 'amulet ถูกทำลาย']
};

function str(detail: Record<string, unknown> | undefined, key: string): string {
  const value = detail?.[key];
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(String).join(', ');
  return '';
}

export function logEntryText(entry: LogEntry, nameOf: (id: string) => string, lang: Language): string {
  const d = entry.detail;
  const label = EVENT_LABELS[entry.type];
  const head = label ? pick(lang, label[0], label[1]) : entry.type;
  const parts: string[] = [];
  const push = (text: string) => {
    if (text) parts.push(text);
  };

  switch (entry.type) {
    case 'game.dealt':
      push(
        pick(
          lang,
          `${str(d, 'playerCount')} players`,
          `ผู้เล่น ${str(d, 'playerCount')} คน`
        )
      );
      break;
    case 'night.begin':
    case 'day.begin':
    case 'day.second':
      push(pick(lang, `Round ${str(d, 'round')}`, `รอบที่ ${str(d, 'round')}`));
      break;
    case 'night.action':
      push(nameOf(str(d, 'actorId')));
      break;
    case 'moderator.kick':
      push(str(d, 'name') || nameOf(str(d, 'playerId')));
      break;
    case 'moderator.kill':
    case 'moderator.revive':
    case 'moderator.role':
    case 'role.change':
      push(nameOf(str(d, 'playerId')));
      if (str(d, 'from') && str(d, 'to')) push(`${str(d, 'from')} → ${str(d, 'to')}`);
      break;
    case 'nomination.make':
    case 'nomination.second':
      push(`${nameOf(str(d, 'actorId'))} → ${nameOf(str(d, 'nomineeId'))}`);
      break;
    case 'vote.cast':
      push(nameOf(str(d, 'voterId')));
      break;
    case 'vote.result':
      push(
        pick(
          lang,
          `${str(d, 'die')} to banish · ${str(d, 'live')} to keep (weight ${str(d, 'total')})`,
          `${str(d, 'die')} เสียงให้ออก · ${str(d, 'live')} เสียงให้อยู่ (น้ำหนัก ${str(d, 'total')})`
        )
      );
      break;
    case 'vote.eliminated':
      push(nameOf(str(d, 'playerId')));
      break;
    case 'vote.failed':
      push(str(d, 'reason') === 'not_majority' ? pick(lang, 'not enough weight', 'น้ำหนักเสียงไม่พอ') : pick(lang, 'nominee died', 'ผู้ถูกเสนอชื่อเสียชีวิต'));
      break;
    case 'player.died':
      push(str(d, 'name') || nameOf(str(d, 'playerId')));
      if (str(d, 'role')) push(str(d, 'role'));
      break;
    case 'hunter.shot':
      push(`${nameOf(str(d, 'hunterId'))} → ${nameOf(str(d, 'targetId'))}`);
      break;
    case 'hunter.skip':
      push(nameOf(str(d, 'hunterId')));
      break;
    case 'vampire.kill':
      push(nameOf(str(d, 'targetId')));
      break;
    case 'lover.chain':
      push(`${nameOf(str(d, 'from'))} → ${nameOf(str(d, 'to'))}`);
      break;
    case 'bomber.chain':
      push(nameOf(str(d, 'playerId')));
      break;
    case 'martyr.saved':
      push(`${nameOf(str(d, 'martyrId'))} → ${nameOf(str(d, 'savedId'))}`);
      break;
    case 'prince.survive':
      push(nameOf(str(d, 'playerId')));
      break;
    case 'winner.extra':
      push(str(d, 'winner') === 'tanner' ? pick(lang, 'Tanner', 'ยาจก') : str(d, 'winner'));
      break;
    case 'game.ended':
      push(winnerLabel(str(d, 'winner'), lang));
      break;
    case 'night.confirm':
    case 'night.review':
    case 'night.review.edit':
      if (Array.isArray(d?.deaths)) {
        const names = (d!.deaths as string[]).map(nameOf).filter(Boolean);
        push(names.length ? names.join(', ') : pick(lang, 'no deaths', 'ไม่มีผู้เสียชีวิต'));
      }
      break;
    default:
      break;
  }

  return parts.length ? `${head}: ${parts.join(' · ')}` : head;
}

export interface LogRoundGroup {
  round: number;
  entries: LogEntry[];
}

export function groupLogByRound(log: LogEntry[]): LogRoundGroup[] {
  const groups = new Map<number, LogEntry[]>();
  let current = 0;
  for (const entry of log) {
    const raw = entry.detail?.round;
    if (typeof raw === 'number' && Number.isFinite(raw)) current = raw;
    const bucket = groups.get(current);
    if (bucket) bucket.push(entry);
    else groups.set(current, [entry]);
  }
  return [...groups.entries()].map(([round, entries]) => ({ round, entries }));
}

export interface KeyVote {
  id: string;
  round: number;
  nomineeName: string;
  live: number;
  die: number;
  total: number;
  outcome: 'eliminated' | 'survived' | 'failed' | 'none';
}

export function keyVotesFromLog(log: LogEntry[], nameOf: (id: string) => string, lang: Language): KeyVote[] {
  const votes: KeyVote[] = [];
  let currentRound = 0;
  let lastNomineeId = '';
  let openVote: KeyVote | null = null;

  for (const entry of log) {
    const raw = entry.detail?.round;
    if (typeof raw === 'number' && Number.isFinite(raw)) currentRound = raw;
    if (entry.type === 'day.begin' || entry.type === 'night.begin') {
      openVote = null;
      lastNomineeId = '';
    } else if (entry.type === 'nomination.make' || entry.type === 'nomination.second') {
      const nomineeId = str(entry.detail, 'nomineeId');
      if (nomineeId) lastNomineeId = nomineeId;
      openVote = null;
    } else if (entry.type === 'vote.result') {
      openVote = {
        id: entry.id,
        round: currentRound,
        nomineeName: lastNomineeId ? nameOf(lastNomineeId) : pick(lang, 'Unknown nominee', 'ไม่ทราบผู้ถูกเสนอชื่อ'),
        live: Number(entry.detail?.live) || 0,
        die: Number(entry.detail?.die) || 0,
        total: Number(entry.detail?.total) || 0,
        outcome: 'none'
      };
      votes.push(openVote);
    } else if (entry.type === 'vote.eliminated' || entry.type === 'vote.failed') {
      const target = openVote ?? votes[votes.length - 1];
      if (target) target.outcome = entry.type === 'vote.eliminated' ? 'eliminated' : 'failed';
      if (entry.type === 'vote.eliminated') {
        const id = str(entry.detail, 'playerId');
        if (id && target) target.nomineeName = nameOf(id);
      }
    }
  }
  return votes;
}

export function keyVoteOutcomeLabel(vote: KeyVote, lang: Language): string {
  switch (vote.outcome) {
    case 'eliminated':
      return pick(lang, 'voted out', 'ถูกโหวตให้ออก');
    case 'failed':
      return pick(lang, 'vote failed', 'โหวตไม่ผ่าน');
    case 'survived':
      return pick(lang, 'survived', 'รอดชีวิต');
    default:
      return '';
  }
}

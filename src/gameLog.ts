import { fullName } from '../shared/accounts';
import type { Language, LogEntry } from './api';
import { pick, roleLabel, winnerLabel } from './i18n';

// Turns the event log into sentences.

const EVENT_LABELS: Record<string, [string, string]> = {
  'night.begin': ['Night begins', 'เริ่มกลางคืน'],
  'night.skipped': ['Role did not act', 'บทบาทไม่ได้ใช้พลัง'],
  'attack.blocked': ['Attack stopped', 'การโจมตีไม่สำเร็จ'],
  'nomination.expired': ['Nomination expired', 'การเสนอชื่อหมดเวลา'],
  'night.action': ['Night action recorded', 'บันทึกการกระทำกลางคืน'],
  'night.review': ['Night review opened', 'เปิดสรุปกลางคืน'],
  'night.review.edit': ['Night deaths adjusted', 'ปรับรายชื่อผู้เสียชีวิตกลางคืน'],
  'night.confirm': ['Dawn confirmed', 'ยืนยันรุ่งอรุณแล้ว'],
  'day.begin': ['Day begins', 'เริ่มกลางวัน'],
  'day.second': ['Second day opened', 'เปิดกลางวันที่สอง'],
  'day.endVote': ['Votes to end the day', 'โหวตจบกลางวัน'],
  'day.endVote.withdrawn': ['Takes back the vote to end the day', 'ถอนโหวตจบกลางวัน'],
  'day.votedToEnd': ['The village ends the day', 'หมู่บ้านโหวตจบกลางวัน'],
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
  'player.left': ['Player left', 'ผู้เล่นออกจากเกม'],
  'player.lost': ['Player lost connection', 'ผู้เล่นหลุดการเชื่อมต่อ'],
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

function ids(detail: Record<string, unknown> | undefined, key: string): string[] {
  const value = detail?.[key];
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
}

interface Person {
  id: string;
  name: string;
  username?: string | null;
}

/** The players, and whoever left during the game: the log still names them. */
export function everyoneIn(log: readonly LogEntry[], players: readonly Person[]): Person[] {
  const left = new Map<string, Person>();
  for (const { detail } of log) {
    const [id, name] = [str(detail, 'playerId'), str(detail, 'name')];
    // The last entry about them is the one that says their username.
    if (id && name && !players.some((player) => player.id === id)) left.set(id, { id, name, username: str(detail, 'username') || null });
  }
  return [...players, ...left.values()];
}

/** What a night action did, by step kind or `kind.choice`. */
const NIGHT_ACTIONS: Record<string, [string, string]> = {
  pack: ['Werewolf attacks', 'มนุษย์หมาป่าโจมตี'],
  'pack.convert': ['Alpha Wolf turns the victim', 'มนุษย์หมาป่าจ่าฝูงเปลี่ยนเหยื่อเป็นหมาป่า'],
  vampire: ['Vampire marks a victim', 'แวมไพร์หมายหัวเหยื่อ'],
  bodyguard: ['Bodyguard protects', 'บอดี้การ์ดปกป้อง'],
  priest: ['Priest blesses', 'นักบวชอวยพร'],
  'witch.heal': ['Witch heals', 'แม่มดช่วยชีวิต'],
  'witch.kill': ['Witch poisons', 'แม่มดวางยาพิษ'],
  'witch.both': ['Witch heals and poisons', 'แม่มดช่วยชีวิตและวางยาพิษ'],
  'magician.heal': ['Magician heals', 'นักมายากลช่วยชีวิต'],
  'magician.kill': ['Magician kills', 'นักมายากลสังหาร'],
  'magician.both': ['Magician heals and kills', 'นักมายากลช่วยชีวิตและสังหาร'],
  huntress: ['Huntress shoots', 'พรานหญิงยิง'],
  revealer: ['Revealer points at', 'ผู้เผยตัวตนชี้ตัว'],
  seer: ['Seer checks', 'เทพพยากรณ์ตรวจสอบ'],
  mystic_seer: ['Mystic Seer checks', 'เทพผู้รู้แจ้งตรวจสอบ'],
  aura_seer: ['Aura Seer checks', 'ญาณทิพย์ตรวจสอบ'],
  sorcerer: ['Sorcerer checks', 'นางปีศาจตรวจสอบ'],
  pi: ['P.I. investigates', 'นักสืบเรื่องลี้ลับสืบสวน'],
  mentalist: ['Mentalist compares', 'นักสะกดจิตเปรียบเทียบ'],
  spellcaster: ['Spellcaster silences', 'จอมเวทปิดปาก'],
  old_hag: ['Old Hag sends away', 'แม่หมอส่งตัวออกไป'],
  cult_leader: ['Cult Leader recruits', 'เจ้าลัทธิชักชวน'],
  troublemaker: ['Troublemaker causes two eliminations', 'ตัวป่วนทำให้มีการขับออกสองคน'],
  cupid: ['Cupid links lovers', 'กามเทพจับคู่รัก'],
  doppelganger: ['Doppelgänger copies', 'ภูตจำแลงเลียนแบบ'],
  hoodlum: ['Hoodlum picks targets', 'อันธพาลเลือกเป้าหมาย'],
  amulet: ['Amulet passed on', 'ส่งต่อเครื่องราง'],
  ghost: ['Ghost whispers', 'พรายกระซิบส่งข้อความ']
};

/** Why someone died, by the `cause` the engine logs. */
const DEATH_CAUSES: Record<string, [string, string]> = {
  werewolf: ['killed by Werewolves', 'ถูกมนุษย์หมาป่าสังหาร'],
  vampire: ['killed by Vampires', 'ถูกแวมไพร์สังหาร'],
  huntress: ['shot by the Huntress', 'ถูกพรานหญิงยิง'],
  hunter: ['shot by the Hunter', 'ถูกนายพรานยิง'],
  witch: ['poisoned by the Witch', 'ถูกแม่มดวางยาพิษ'],
  magician: ['killed by the Magician', 'ถูกนักมายากลสังหาร'],
  revealer: ['exposed by the Revealer', 'ถูกผู้เผยตัวตนชี้ตัว'],
  revealer_backfire: ['pointed at an innocent player', 'ชี้ตัวผู้บริสุทธิ์'],
  old_man: ['died of old age', 'เสียชีวิตตามวัย'],
  tough_guy_delayed: ['died of last night’s wounds', 'เสียชีวิตจากบาดแผลเมื่อคืนก่อน'],
  ghost: ['the Ghost dies on night one', 'พรายกระซิบเสียชีวิตในคืนแรก'],
  lover: ['died of a broken heart', 'ตรอมใจตายตามคู่รัก'],
  bomber: ['caught in the bomb blast', 'โดนระเบิด'],
  vote: ['voted out', 'ถูกโหวตออก'],
  martyr: ['died in someone’s place', 'ยอมตายแทน'],
  teenage_werewolf: ['did not say “werewolf”', 'ไม่ได้พูดคำว่า “มนุษย์หมาป่า”'],
  moderator: ['removed by the moderator', 'ผู้ดำเนินเกมนำออก']
};

const BLOCKED_BY: Record<string, [string, string]> = {
  bodyguard: ['saved by the Bodyguard', 'บอดี้การ์ดช่วยไว้'],
  priest: ['saved by the Priest', 'นักบวชช่วยไว้'],
  witch: ['saved by the Witch', 'แม่มดช่วยไว้'],
  magician: ['saved by the Magician', 'นักมายากลช่วยไว้'],
  amulet: ['saved by the Amulet', 'เครื่องรางช่วยไว้'],
  vampire: ['Vampires survive the pack', 'แวมไพร์ไม่ตายจากฝูงหมาป่า'],
  tough_guy: ['wounded, dies next night', 'บาดเจ็บ จะเสียชีวิตคืนถัดไป'],
  cursed: ['joined the attackers instead', 'เข้าร่วมฝ่ายผู้โจมตีแทน'],
  alpha_convert: ['turned into a Werewolf', 'กลายเป็นมนุษย์หมาป่า']
};

const ATTACKERS: Record<string, [string, string]> = {
  werewolf: ['Werewolves', 'มนุษย์หมาป่า'],
  vampire: ['Vampires', 'แวมไพร์'],
  huntress: ['Huntress', 'พรานหญิง'],
  witch: ['Witch', 'แม่มด'],
  magician: ['Magician', 'นักมายากล'],
  revealer: ['Revealer', 'ผู้เผยตัวตน']
};

function label(table: Record<string, [string, string]>, key: string, lang: Language): string {
  const entry = table[key];
  return entry ? pick(lang, entry[0], entry[1]) : '';
}

/** What a choice at night did, such as "Seer checks". Empty for a kind this version does not know. */
export function actionTitle(kind: string, choice: string, lang: Language): string {
  return label(NIGHT_ACTIONS, `${kind}.${choice}`, lang) || label(NIGHT_ACTIONS, kind, lang);
}

export const causeText = (cause: string, lang: Language): string => label(DEATH_CAUSES, cause, lang);
export const blockedText = (blockedBy: string, lang: Language): string => label(BLOCKED_BY, blockedBy, lang);

function nightActionText(d: Record<string, unknown> | undefined, nameOf: (id: string) => string, lang: Language): string {
  const actor = nameOf(str(d, 'actorId'));
  const choice = str(d, 'choice');
  if (choice === 'skip' || choice === 'identify') {
    const role = roleLabel(str(d, 'role'), lang);
    const did =
      choice === 'skip'
        ? pick(lang, 'chose not to act', 'เลือกไม่ใช้พลัง')
        : pick(lang, 'woke up and looked', 'ลืมตาดูแล้ว');
    return `${role} ${did}: ${actor}`;
  }
  const kind = str(d, 'kind');
  const head = actionTitle(kind, choice, lang);
  // Games started before actions were logged in detail.
  if (!head || !Array.isArray(d?.targetIds)) return '';
  const targets = ids(d, 'targetIds').map(nameOf).join(' + ');
  const parts = [targets ? `${actor} → ${targets}` : actor];
  if (kind === 'ghost' && str(d, 'text')) parts.push(`“${str(d, 'text')}”`);
  if (str(d, 'healTargetId')) parts.push(`${pick(lang, 'healed', 'ช่วย')} ${nameOf(str(d, 'healTargetId'))}`);
  if (str(d, 'resultEn')) parts.push(pick(lang, str(d, 'resultEn'), str(d, 'resultTh')));
  return `${head}: ${parts.join(' · ')}`;
}

export function logEntryText(entry: LogEntry, nameOf: (id: string) => string, lang: Language): string {
  const d = entry.detail;
  if (entry.type === 'night.action') {
    const text = nightActionText(d, nameOf, lang);
    if (text) return text;
  }
  const head = label(EVENT_LABELS, entry.type, lang) || entry.type;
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
    case 'player.left':
    case 'player.lost':
      push(fullName({ name: str(d, 'name') || nameOf(str(d, 'playerId')), username: str(d, 'username') }));
      break;
    case 'moderator.kill':
    case 'moderator.revive':
    case 'moderator.role':
    case 'role.change':
      push(nameOf(str(d, 'playerId')));
      if (str(d, 'from') && str(d, 'to')) push(`${roleLabel(str(d, 'from'), lang)} → ${roleLabel(str(d, 'to'), lang)}`);
      break;
    case 'day.endVote':
    case 'day.endVote.withdrawn':
      push(nameOf(str(d, 'playerId')));
      break;
    case 'day.votedToEnd':
      push(pick(lang, `${str(d, 'votes')} votes, ${str(d, 'needed')} needed`, `${str(d, 'votes')} เสียง ต้องการ ${str(d, 'needed')} เสียง`));
      break;
    case 'nomination.make':
    case 'nomination.second':
      push(`${nameOf(str(d, 'actorId'))} → ${nameOf(str(d, 'nomineeId'))}`);
      break;
    case 'vote.cast':
      push(nameOf(str(d, 'voterId')));
      if (str(d, 'choice')) push(str(d, 'choice') === 'die' ? pick(lang, 'die', 'ให้ตาย') : pick(lang, 'live', 'ให้อยู่'));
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
      if (str(d, 'nomineeId')) push(nameOf(str(d, 'nomineeId')));
      push(str(d, 'reason') === 'not_majority' ? pick(lang, 'not enough weight', 'น้ำหนักเสียงไม่พอ') : pick(lang, 'nominee died', 'ผู้ถูกเสนอชื่อเสียชีวิต'));
      break;
    case 'player.died':
      // The oldest games say only the name.
      push(str(d, 'playerId') ? nameOf(str(d, 'playerId')) : str(d, 'name'));
      if (str(d, 'role')) push(roleLabel(str(d, 'role'), lang));
      {
        const cause = label(DEATH_CAUSES, str(d, 'cause') || str(d, 'source'), lang);
        const by = ids(d, 'byIds').map(nameOf).join(', ');
        if (cause) push(by ? `${cause}: ${by}` : cause);
      }
      break;
    case 'attack.blocked': {
      const attacker = label(ATTACKERS, str(d, 'source'), lang);
      const by = ids(d, 'byIds').map(nameOf).join(', ');
      push(`${by ? `${attacker}: ${by}` : attacker} → ${nameOf(str(d, 'targetId'))}`);
      push(label(BLOCKED_BY, str(d, 'blockedBy'), lang));
      break;
    }
    case 'night.skipped':
      push(str(d, 'kind') === 'pack' ? pick(lang, 'Werewolves', 'มนุษย์หมาป่า') : roleLabel(str(d, 'roleKey'), lang));
      push(ids(d, 'actorIds').map(nameOf).join(', '));
      break;
    case 'nomination.expired':
      push(nameOf(str(d, 'nomineeId')));
      push(pick(lang, 'nobody seconded', 'ไม่มีผู้รับรอง'));
      break;
    case 'teenage.judge':
      push(nameOf(str(d, 'playerId')));
      push(d?.said ? pick(lang, 'said “werewolf”', 'พูดคำว่า “มนุษย์หมาป่า” แล้ว') : label(DEATH_CAUSES, 'teenage_werewolf', lang));
      break;
    case 'amulet.destroyed':
      push(nameOf(str(d, 'holderId')));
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
      push(`${nameOf(str(d, 'playerId'))} → ${ids(d, 'neighbors').map(nameOf).join(', ')}`);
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

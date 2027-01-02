import { fullName } from '../shared/accounts';
import type { Language, LogEntry } from './api';
import { actionTitle, blockedText, causeText, everyoneIn } from './gameLog';
import { pick, roleLabel, winnerLabel } from './i18n';

// Tells a finished game as a story: one chapter for each night and each day, without
// the clicks and the single votes that fill the log.

export interface StoryPerson {
  id: string;
  /** "Nick (username)" */
  name: string;
  /** What they were at that moment, which may not be what they ended as. */
  roleKey: string | null;
}

export interface StoryOutcome {
  text: string;
  tone: 'danger' | 'calm' | 'neutral';
}

export interface StoryBeat {
  id: string;
  title: string;
  actors: StoryPerson[];
  targets: StoryPerson[];
  outcome?: StoryOutcome;
  notes: string[];
  /** The last word of the story: who won. */
  ending?: boolean;
}

export interface StoryChapter {
  id: string;
  time: 'night' | 'day';
  round: number;
  beats: StoryBeat[];
}

/** Everyone who was in the game to its end, as the server tells it. */
export interface CastMember {
  id: string;
  name: string;
  username?: string | null;
  roleKey: string;
  dealtKey: string;
}

type Detail = Record<string, unknown>;

const text = (detail: Detail | undefined, key: string): string => {
  const value = detail?.[key];
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';
};
const list = (detail: Detail | undefined, key: string): string[] => {
  const value = detail?.[key];
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
};

interface Attack {
  targetId: string;
  source: string;
  blockedBy?: string;
}

/** The attack that a choice at night stands for, by the name the engine gives it. */
const ATTACK_OF: Record<string, string> = { huntress: 'huntress', revealer: 'revealer', 'witch.kill': 'witch', 'magician.kill': 'magician' };
/** Attacks that made a wolf of their victim, and the changes of role that come with them. */
const TURNED = ['alpha_convert', 'cursed'];
const TOLD_CHANGES = ['alpha_wolf', 'cursed'];
const ROLE_EVENTS = ['role.change', 'role.drunk', 'moderator.role'];

/** What everyone was when the game began: a role given by the moderator hides the one before it. */
function rolesAtFirst(log: readonly LogEntry[], cast: readonly CastMember[]): Map<string, string> {
  const roles = new Map(cast.map(({ id, dealtKey }) => [id, dealtKey]));
  const seen = new Set<string>();
  for (const { type, detail } of log) {
    const id = text(detail, 'playerId');
    if (type === 'player.died' && !roles.has(id)) roles.set(id, text(detail, 'role'));
    if (!ROLE_EVENTS.includes(type) || seen.has(id)) continue;
    seen.add(id);
    roles.set(id, type === 'role.drunk' ? 'drunk' : text(detail, 'from'));
  }
  return roles;
}

class Storyteller {
  private readonly names: Map<string, string>;
  private readonly roles: Map<string, string>;

  constructor(
    log: readonly LogEntry[],
    cast: readonly CastMember[],
    private readonly lang: Language
  ) {
    this.names = new Map(everyoneIn(log, cast).map((person) => [person.id, fullName(person)]));
    this.roles = rolesAtFirst(log, cast);
  }

  night(chapterId: string, entries: readonly LogEntry[]): StoryBeat[] {
    const { lang } = this;
    const last = (type: string) => entries.filter((entry) => entry.type === type).at(-1);
    const review = last('night.review');
    const attacks = (review?.detail?.attacks ?? []) as Attack[];
    const confirmed = Boolean(last('night.confirm'));
    const isDeath = ({ type }: LogEntry) => type === 'player.died';
    // Someone who died before the attacks were settled had been brought back: that death was another one.
    const settled = entries.slice(review ? entries.indexOf(review) : 0).filter(isDeath);
    const told = new Set<string>();

    const fateOf = ({ targetId, source, blockedBy }: Attack): StoryOutcome | undefined => {
      if (blockedBy && blockedBy !== 'already_dead') {
        return { text: blockedText(blockedBy, lang), tone: TURNED.includes(blockedBy) ? 'danger' : 'calm' };
      }
      if (!confirmed) return undefined;
      const deaths = settled.filter(({ detail }) => text(detail, 'playerId') === targetId);
      if (deaths.length === 0) return { text: pick(lang, 'spared by the moderator', 'ผู้ดำเนินเกมไว้ชีวิต'), tone: 'calm' };
      const diedOf = (cause: string) => deaths.find(({ detail }) => text(detail, 'cause') === cause);
      const death = diedOf(source);
      if (death) told.add(death.id);
      // Spared, and then caught by something else, which tells it itself.
      else if (!attacks.some((attack) => attack.targetId === targetId && diedOf(attack.source))) return undefined;
      return { text: pick(lang, 'did not live to see the morning', 'ไม่รอดถึงเช้า'), tone: 'danger' };
    };

    // Someone can choose again until their turn is over: only the last choice counts.
    const choices = new Map<string, LogEntry>();
    for (const entry of entries) {
      if (entry.type === 'night.action') choices.set(`${text(entry.detail, 'kind')}:${text(entry.detail, 'actorId')}`, entry);
    }
    const made = [...choices.values()].filter(
      // Games started before actions were logged in detail have no targets.
      ({ detail }) => Array.isArray(detail?.targetIds) && !['skip', 'identify'].includes(text(detail, 'choice'))
    );

    const beats: StoryBeat[] = [];
    const pack = made.filter(({ detail }) => text(detail, 'kind') === 'pack');
    const packBeats = (): StoryBeat[] => {
      const actors = pack.map(({ detail }) => this.who(text(detail, 'actorId')));
      const title = pick(lang, 'The pack attacks', 'ฝูงหมาป่าโจมตี');
      const hits = attacks.filter(({ source }) => source === 'werewolf');
      if (hits.length > 0) {
        return hits.map((hit) => ({ id: `${pack[0]!.id}:${hit.targetId}`, title, actors, targets: [this.who(hit.targetId)], outcome: fateOf(hit), notes: [] }));
      }
      const targets = [...new Set(pack.flatMap(({ detail }) => list(detail, 'targetIds')))];
      if (targets.length === 0) return [];
      const failed: StoryOutcome = { text: pick(lang, 'could not attack that night', 'คืนนั้นโจมตีไม่ได้'), tone: 'neutral' };
      return [{ id: pack[0]!.id, title, actors, targets: targets.map((id) => this.who(id)), outcome: review ? failed : undefined, notes: [] }];
    };

    for (const entry of made) {
      if (entry === pack[0]) beats.push(...packBeats());
      else if (!pack.includes(entry)) beats.push(...this.choice(entry, attacks, fateOf));
      // Vampires who marked the same victim did it together.
      const [before, latest] = beats.slice(-2);
      if (text(entry.detail, 'kind') === 'vampire' && latest && before?.title === latest.title && before.targets[0]?.id === latest.targets[0]?.id) {
        beats.splice(-2, 2, { ...before, actors: [...before.actors, ...latest.actors] });
      }
    }
    for (const entry of entries) {
      if (!told.has(entry.id)) beats.push(...this.event(entry));
    }
    if (confirmed && !entries.some(isDeath)) {
      this.addBeforeEnding(beats, this.line(`${chapterId}:quiet`, pick(lang, 'Nobody died that night', 'คืนนั้นไม่มีใครเสียชีวิต')));
    }
    return beats;
  }

  /** `over` is false for the day on which the game ended. */
  day(chapterId: string, entries: readonly LogEntry[], over: boolean): StoryBeat[] {
    const { lang } = this;
    const beats: StoryBeat[] = [];
    let vote: { beat: StoryBeat; by: string; ballots: Map<string, string>; counted: boolean } | null = null;
    const nameList = (ids: string[]) => (ids.length > 0 ? `: ${ids.map((id) => this.who(id).name).join(', ')}` : '');
    const gone = new Set<string>();

    const close = () => {
      if (vote && !vote.beat.outcome) {
        vote.beat.outcome = gone.has(vote.beat.targets[0]!.id)
          ? { text: pick(lang, 'died before the vote was over', 'เสียชีวิตก่อนโหวตเสร็จ'), tone: 'neutral' }
          : { text: pick(lang, 'never came to a decision', 'ไม่ได้ข้อสรุป'), tone: 'neutral' };
      }
      vote = null;
    };
    const decide = (outcome: StoryOutcome) => {
      if (vote) vote.beat.outcome = outcome;
    };

    for (const entry of entries) {
      const d = entry.detail;
      switch (entry.type) {
        case 'nomination.make': {
          close();
          const nominee = this.who(text(d, 'nomineeId'));
          const by = this.who(text(d, 'actorId')).name;
          const beat: StoryBeat = {
            id: entry.id,
            title: pick(lang, `${nominee.name} is nominated`, `${nominee.name} ถูกเสนอชื่อ`),
            actors: [],
            targets: [nominee],
            notes: [pick(lang, `by ${by}`, `โดย ${by}`)]
          };
          vote = { beat, by, ballots: new Map(), counted: false };
          beats.push(beat);
          break;
        }
        case 'nomination.second':
          if (vote) {
            const second = this.who(text(d, 'actorId')).name;
            vote.beat.title = pick(lang, `The village votes on ${vote.beat.targets[0]!.name}`, `หมู่บ้านโหวต ${vote.beat.targets[0]!.name}`);
            vote.beat.notes = [pick(lang, `Nominated by ${vote.by}, seconded by ${second}`, `เสนอโดย ${vote.by} รับรองโดย ${second}`)];
          }
          break;
        case 'vote.cast':
          vote?.ballots.set(text(d, 'voterId'), text(d, 'choice'));
          break;
        case 'vote.result':
          if (vote) {
            const { ballots } = vote;
            const voted = (choice: string) => nameList([...ballots].filter(([, chosen]) => chosen === choice).map(([id]) => id));
            vote.beat.notes.push(
              pick(lang, `${text(d, 'die')} to banish${voted('die')}`, `ให้ออก ${text(d, 'die')} เสียง${voted('die')}`),
              pick(lang, `${text(d, 'live')} to keep${voted('live')}`, `ให้อยู่ ${text(d, 'live')} เสียง${voted('live')}`)
            );
          }
          break;
        case 'vote.eliminated':
          decide({ text: pick(lang, 'voted out', 'ถูกโหวตออก'), tone: 'danger' });
          break;
        case 'vote.failed':
          if (text(d, 'reason') === 'not_majority') decide({ text: pick(lang, 'stays in the village', 'ได้อยู่ต่อ'), tone: 'calm' });
          break;
        case 'prince.survive':
          decide({ text: pick(lang, 'is the Prince, and stays', 'เป็นเจ้าชาย จึงได้อยู่ต่อ'), tone: 'calm' });
          break;
        case 'martyr.saved': {
          const martyr = this.who(text(d, 'martyrId')).name;
          decide({ text: pick(lang, `${martyr} died in their place`, `${martyr} ยอมตายแทน`), tone: 'calm' });
          break;
        }
        case 'nomination.expired':
          decide({ text: pick(lang, 'nobody seconded', 'ไม่มีผู้รับรอง'), tone: 'neutral' });
          break;
        case 'player.died':
          gone.add(text(d, 'playerId'));
          // The vote before it says so already.
          if (!['vote', 'martyr'].includes(text(d, 'cause') || text(d, 'source'))) beats.push(...this.event(entry));
          break;
        default:
          beats.push(...this.event(entry));
      }
    }
    close();
    if (over && beats.every(({ ending }) => ending)) {
      this.addBeforeEnding(beats, this.line(`${chapterId}:quiet`, pick(lang, 'Nobody was put to the vote', 'ไม่มีใครถูกเสนอชื่อ')));
    }
    return beats;
  }

  /** What can happen at any time. Most of the log says nothing that the story needs. */
  event({ id, type, detail: d }: LogEntry): StoryBeat[] {
    const { lang } = this;
    const person = () => this.who(text(d, 'playerId'));
    switch (type) {
      case 'player.died': {
        const dead = person();
        const actors = list(d, 'byIds').filter((by) => by !== dead.id);
        return [
          {
            id,
            title: pick(lang, `${dead.name} dies`, `${dead.name} เสียชีวิต`),
            actors: actors.map((by) => this.who(by)),
            targets: [dead],
            outcome: { text: causeText(text(d, 'cause') || text(d, 'source'), lang) || pick(lang, 'did not live to see the morning', 'ไม่รอดถึงเช้า'), tone: 'danger' },
            notes: []
          }
        ];
      }
      case 'role.change':
      case 'role.drunk':
      case 'moderator.role': {
        const before = person();
        const to = text(d, 'to') || text(d, 'role');
        this.roles.set(before.id, to);
        if (TOLD_CHANGES.includes(text(d, 'reason'))) return [];
        const role = roleLabel(to, lang);
        return [
          {
            id,
            title: pick(lang, `${before.name} becomes another`, `${before.name} เปลี่ยนบทบาท`),
            actors: [before],
            targets: [this.who(before.id)],
            outcome: { text: pick(lang, `now the ${role}`, `กลายเป็น${role}`), tone: 'neutral' },
            notes: []
          }
        ];
      }
      case 'hunter.skip':
        return [{ ...this.line(id, pick(lang, 'The Hunter holds fire', 'นายพรานไม่ยิง')), targets: [this.who(text(d, 'hunterId'))] }];
      case 'moderator.revive':
        return [{ ...this.line(id, pick(lang, `${person().name} is back in the game`, `${person().name} กลับเข้าเกม`)), targets: [person()] }];
      case 'moderator.kick':
      case 'player.left':
      case 'player.lost':
        return [this.line(id, pick(lang, `${person().name} leaves the game`, `${person().name} ออกจากห้อง`))];
      case 'game.ended':
        return [{ ...this.line(id, winnerLabel(text(d, 'winner'), lang)), ending: true }];
      default:
        return [];
    }
  }

  private who(id: string): StoryPerson {
    return { id, name: this.names.get(id) ?? pick(this.lang, 'Someone who left', 'คนที่ออกไปแล้ว'), roleKey: this.roles.get(id) || null };
  }

  private line(id: string, title: string): StoryBeat {
    return { id, title, actors: [], targets: [], notes: [] };
  }

  private addBeforeEnding(beats: StoryBeat[], beat: StoryBeat): void {
    const end = beats.findIndex(({ ending }) => ending);
    beats.splice(end < 0 ? beats.length : end, 0, beat);
  }

  /** One choice at night. The Witch who used both potions gets a beat for each. */
  private choice({ id, detail: d }: LogEntry, attacks: Attack[], fateOf: (attack: Attack) => StoryOutcome | undefined): StoryBeat[] {
    const { lang } = this;
    const [kind, chosen, actorId] = [text(d, 'kind'), text(d, 'choice'), text(d, 'actorId')];
    const actors = [this.who(actorId)];
    const targetIds = list(d, 'targetIds');
    if (chosen === 'both') {
      return ['heal', 'kill'].flatMap((half) =>
        this.choice({ id: `${id}:${half}`, at: 0, type: 'night.action', detail: { ...d, choice: half, ...(half === 'kill' && { healTargetId: null }) } }, attacks, fateOf)
      );
    }
    const healed = chosen === 'heal' ? text(d, 'healTargetId') || targetIds[0] || attacks.find(({ source }) => source === 'werewolf')?.targetId : undefined;
    const targets = (healed ? [healed] : targetIds).map((target) => this.who(target));
    // The Amulet stays where it is, or the Ghost has nothing to say.
    if (targets.length === 0 && !text(d, 'text') && kind !== 'troublemaker') return [];
    const source = ATTACK_OF[`${kind}.${chosen}`] ?? ATTACK_OF[kind];
    const attack = source && attacks.find((entry) => entry.source === source && targetIds.includes(entry.targetId));
    const learned = pick(lang, text(d, 'resultEn'), text(d, 'resultTh'));
    return [
      {
        id,
        title: actionTitle(kind, chosen, lang) || roleLabel(text(d, 'role'), lang),
        actors,
        targets,
        outcome: attack ? fateOf(attack) : learned ? { text: learned, tone: 'neutral' } : undefined,
        notes: text(d, 'text') ? [`“${text(d, 'text')}”`] : []
      }
    ];
  }
}

/** The chapters of a game that is over. Empty when it ended before its first night. */
export function tellStory(log: readonly LogEntry[], cast: readonly CastMember[], lang: Language): StoryChapter[] {
  const teller = new Storyteller(log, cast, lang);
  const parts: Array<{ id: string; time: 'night' | 'day'; round: number; entries: LogEntry[] }> = [];
  const before: StoryBeat[] = [];
  for (const entry of log) {
    if (entry.type === 'night.begin' || entry.type === 'day.begin') {
      parts.push({ id: entry.id, time: entry.type === 'night.begin' ? 'night' : 'day', round: Number(entry.detail?.round) || 1, entries: [] });
    } else if (parts.length > 0) parts.at(-1)!.entries.push(entry);
    // Roles the moderator hands out before the first night are no story yet.
    else before.push(...teller.event(entry).filter(() => ['player.died', 'moderator.revive'].includes(entry.type)));
  }
  return parts.map(({ id, time, round, entries }, index) => {
    const beats = time === 'night' ? teller.night(id, entries) : teller.day(id, entries, index < parts.length - 1);
    return { id, time, round, beats: index === 0 ? [...before, ...beats] : beats };
  });
}

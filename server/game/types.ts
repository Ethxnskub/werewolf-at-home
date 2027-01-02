import type { GameSettings, Language, NightResolvedView, Phase, VoteResultView } from '../../shared/views.js';

export interface PlayerFlags {
  lovers?: string[];
  cultMember?: boolean;
  cultJoinedRound?: number;
  doppelTarget?: string;
  hoodlumChoices?: string[];
  alphaPowerUsed?: boolean;
  huntressUsed?: boolean;
  priestUsed?: boolean;
  /** By the Priest. The next attack on them at night fails. */
  blessed?: boolean;
  sorcererUsed?: boolean;
  piUsed?: boolean;
  troublemakerUsed?: boolean;
  cursedConverted?: boolean;
  delayedDeathRound?: number;
  silencedRound?: number;
  banishedRound?: number;
  martyrUsed?: boolean;
  ghostLetter?: string;
  ghostLetters?: string[];
  drunkRevealed?: boolean;
  diedRound?: number;
  diedBy?: string;
  bodyguardLastTarget?: string;
  witchHealUsed?: boolean;
  witchKillUsed?: boolean;
  magicianHealUsed?: boolean;
  magicianKillUsed?: boolean;
  revealerUsed?: boolean;
  alphaConvertRound?: number;
  oldManTriggered?: boolean;
  hunterUsed?: boolean;
  madBomberResolved?: boolean;
  princeUsed?: boolean;
  spellcasterUsedOn?: string[];
  teenageJudgedRound?: number;
}

export interface GamePlayer {
  id: string;
  name: string;
  seatNo: number;
  connected: boolean;
  language: Language;
  tokenHash: string;
  /** Missing for guests, and in games from before there were accounts. */
  accountId?: string | null;
  username?: string | null;
  role: string;
  originalRole: string;
  alive: boolean;
  /** Gave up their seat after they had died or the game was over. They stay part of its story. */
  left?: boolean;
  ready: boolean;
  flags: PlayerFlags;
}

export type { GameSettings, Language, Phase };

export interface NightAction {
  actorId: string;
  kind: string;
  targetId?: string | null;
  targetIds?: string[];
  healTargetId?: string | null;
  choice?: string;
  text?: string;
}

export type StepKind =
  | 'amulet'
  | 'doppelganger'
  | 'cupid'
  | 'mason'
  | 'pack'
  | 'minion'
  | 'vampire'
  | 'priest'
  | 'seer'
  | 'mystic_seer'
  | 'aura_seer'
  | 'mentalist'
  | 'sorcerer'
  | 'pi'
  | 'hoodlum'
  | 'spellcaster'
  | 'old_hag'
  | 'cult_leader'
  | 'troublemaker'
  | 'ghost'
  | 'bodyguard'
  | 'witch'
  | 'magician'
  | 'huntress'
  | 'revealer'
  | 'drunk';

export interface NightStep {
  id: string;
  roleKey: string;
  kind: StepKind;
  actorIds: string[];
  labelEn: string;
  labelTh: string;
  scriptEn: string;
  scriptTh: string;
  legalTargets: string[];
  optional: boolean;
  status: 'waiting' | 'done' | 'skipped';
  noteOnly?: boolean;
  meta?: {
    pickCount?: number;
    identify?: boolean;
    packDouble?: boolean;
    alphaCanConvert?: boolean;
    packBlocked?: boolean;
    allyIds?: string[];
  };
}

export type NightResult = NightResolvedView;

export interface NightState {
  steps: NightStep[];
  currentIndex: number;
  /** What was chosen so far. Look them up with `choiceOf`: older saved nights use other keys. */
  actions: Record<string, NightAction>;
  packTargets: string[];
  alphaConvert?: boolean;
  resolved?: NightResult | null;
  confirmed?: boolean;
  privateResults?: Record<string, NightResult['inspected'][number]>;
  /** When the open turn began, and when everyone in it had chosen. */
  openedAt?: number;
  doneAt?: number | null;
}

export interface Nomination {
  id: string;
  nomineeId: string;
  nominatorId: string;
  seconderId?: string | null;
  status: 'nominated' | 'seconded' | 'voting' | 'passed' | 'eliminated' | 'failed';
  votes: Record<string, 'live' | 'die'>;
  voteWeights: Record<string, number>;
  /** The Martyr who will die in the nominee's place if the vote passes. */
  martyrId?: string | null;
  result?: VoteResult | null;
}

export type VoteResult = VoteResultView;

/** The latest player removed by a vote, kept after the day ends so everyone can be told. */
interface VoteOut {
  id: string;
  /** Missing in games saved before there were other announcements to order it against. */
  at?: number;
  round: number;
  playerId: string;
  /** Set when a Martyr died in place of this nominee. */
  savedId: string | null;
  alsoDied: string[];
  live: number;
  die: number;
}

/** Someone who died in daylight without a vote, so the village has to be told. */
export interface DayDeath {
  id: string;
  at: number;
  round: number;
  cause: 'hunter' | 'other';
  playerId: string;
  /** Who did it, when the village may know. */
  byId: string | null;
  alsoDied: string[];
}

export interface DayState {
  timerEndsAt: number | null;
  remainingMs: number;
  paused: boolean;
  nomination: Nomination | null;
  /** Until when each player whose nomination is over has to wait with the next one. */
  nominateAfter?: Record<string, number>;
  nominationDeadline?: number | null;
  voteDeadline: number | null;
  doubleElimination: boolean;
  banishedPlayerId: string | null;
  silencedPlayerId: string | null;
  lastVoteResult: VoteResult | null;
  vampireKillTriggered: boolean;
  /** Players who want to end the day early. */
  endVotes?: string[];
}

interface AmuletState {
  holderId: string;
  previousHolders: string[];
  destroyed: boolean;
  attacked: boolean;
}

interface GameLogEntry {
  id: string;
  at: number;
  type: string;
  detail: Record<string, unknown>;
}

export interface GameState {
  id: string;
  roomId: string;
  roomCode: string;
  phase: Phase;
  /** When the last scene began or someone was announced dead, which all screens show together. */
  sceneAt?: number;
  round: number;
  players: GamePlayer[];
  roleCounts: Record<string, number>;
  settings: GameSettings;
  night: NightState | null;
  day: DayState | null;
  lovers: [string, string] | null;
  cultMembers: string[];
  amulet: AmuletState | null;
  pendingVampireKill: { targetId: string; round: number; byIds?: string[] } | null;
  lastVoteOut?: VoteOut | null;
  dayDeaths?: DayDeath[];
  packVictimsNextNight: number;
  packBlockedNextNight: boolean;
  alphaConvertAvailable: boolean;
  winner: string | null;
  winners: string[];
  endedReason: string | null;
  endedReasonTh: string | null;
  /** Everything waits until this Hunter has fired or held fire. */
  pendingHunterShot: {
    hunterId: string;
    source: 'night' | 'vote';
    /** When the wait began, to give the clocks that time back. */
    at?: number;
    /** The day was over when the Hunter died, so the night comes next. */
    endsDay?: boolean;
  } | null;
  log: GameLogEntry[];
  createdAt: number;
  updatedAt: number;
}

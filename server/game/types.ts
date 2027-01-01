import type { GameSettings } from '../../shared/views.js';

export type Language = 'en' | 'th';
export type Phase = 'LOBBY' | 'DEALING' | 'NIGHT' | 'DAWN_REVIEW' | 'DAY' | 'VOTING' | 'ENDED';

export interface PlayerFlags {
  lovers?: string[];
  cultMember?: boolean;
  cultJoinedRound?: number;
  doppelTarget?: string;
  hoodlumChoices?: string[];
  alphaPowerUsed?: boolean;
  huntressUsed?: boolean;
  priestUsed?: boolean;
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
  role: string;
  originalRole: string;
  alive: boolean;
  ready: boolean;
  flags: PlayerFlags;
}

export type { GameSettings };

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
  | 'cursed'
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
  allowSelf: boolean;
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

export interface AttackRecord {
  targetId: string;
  source: string;
  blockedBy?: string;
  convertedTo?: string;
  delayed?: boolean;
}

export type NightVerdictTone = 'danger' | 'safe' | 'neutral';

export interface NightResult {
  attacks: AttackRecord[];
  deaths: string[];
  saved: Array<{ targetId: string; by: string }>;
  changes: Array<{ playerId: string; from: string; to: string; reason: string }>;
  notes: Array<{ en: string; th: string }>;
  inspected: Array<{ actorId: string; targetId: string; resultEn: string; resultTh: string; tone: NightVerdictTone }>;
}

export interface NightState {
  steps: NightStep[];
  currentIndex: number;
  actions: Record<string, NightAction>;
  packTargets: string[];
  alphaConvert?: boolean;
  resolved?: NightResult | null;
  confirmed?: boolean;
  privateResults?: Record<string, NightResult['inspected'][number]>;
}

export interface Nomination {
  id: string;
  nomineeId: string;
  nominatorId: string;
  seconderId?: string | null;
  status: 'nominated' | 'seconded' | 'voting' | 'passed' | 'eliminated' | 'failed';
  votes: Record<string, 'live' | 'die'>;
  voteWeights: Record<string, number>;
  result?: VoteResult | null;
}

export interface VoteResult {
  nomineeId: string;
  live: number;
  die: number;
  totalVotes: number;
  eliminated: boolean;
  skipReason?: string;
  princeSurvived?: boolean;
  martyrSaved?: boolean;
  secondEliminationId?: string | null;
}

/** The latest player removed by a vote, kept after the day ends so everyone can be told. */
export interface VoteOut {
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

export interface AmuletState {
  holderId: string;
  previousHolders: string[];
  destroyed: boolean;
  attacked: boolean;
}

export interface GameLogEntry {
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
  extraWinners: string[];
  winner: string | null;
  winners: string[];
  endedReason: string | null;
  endedReasonTh: string | null;
  pendingHunterShot: { hunterId: string; source: 'night' | 'vote' } | null;
  log: GameLogEntry[];
  createdAt: number;
  updatedAt: number;
}

import type { GameTimers } from './timers.js';

export type Language = 'en' | 'th';

export type Phase = 'LOBBY' | 'DEALING' | 'NIGHT' | 'DAWN_REVIEW' | 'DAY' | 'VOTING' | 'ENDED';

export interface GameSettings {
  revealOnDeath: boolean;
  amuletOn: boolean;
  /** The night and the morning go on by themselves, and the moderator may play. Missing on older games. */
  auto?: boolean;
  /** Missing on games dealt before timers could be chosen. */
  timers?: GameTimers;
}

export type AwardKey =
  | 'detective'
  | 'disguise'
  | 'guardian'
  | 'suspect'
  | 'accuser'
  | 'misled'
  | 'lovers'
  | 'first_out';

/** A title given at the end of a game. `count` is 0 when there is nothing to count. */
export interface AwardView {
  key: AwardKey;
  playerIds: string[];
  count: number;
}

/** Who is logged in, as they see it themselves. Nobody else is shown an email address. */
export interface AccountView {
  email: string;
  username: string;
}

/** One line of the moderator's list of rooms. */
export interface RoomSummaryView {
  code: string;
  phase: Phase;
  round: number;
  playerCount: number;
  auto: boolean;
  createdAt: number;
}

export interface PastGame {
  id: string;
  endedAt: number;
  winner: string | null;
  rounds: number;
  players: Array<{ name: string; username?: string | null; roleKey: string; won: boolean; survived: boolean }>;
  awards: Array<{ key: AwardKey; names: string[] }>;
}

export interface PlayerStats {
  /** The nickname they played with last. */
  name: string;
  username: string | null;
  games: number;
  wins: number;
  survived: number;
  awards: number;
  topRole: string | null;
}

export interface StatsView {
  totalGames: number;
  /** Whether wins count for accounts, or for nicknames where there are none. */
  byAccount: boolean;
  leaderboard: PlayerStats[];
  /** The latest games, newest first. */
  games: PastGame[];
}

/** Everyone, the living wolves, or those who are out together with the watchers. */
export type ChatChannel = 'all' | 'wolves' | 'dead';

/** Why someone cannot write to everyone right now. */
export type ChatClosed = 'night' | 'silenced' | 'away' | 'out' | 'letters' | 'shot' | 'watching' | 'playing';

export interface ChatMessageView {
  id: string;
  channel: ChatChannel;
  senderId: string;
  name: string;
  /** Null for a guest, the moderator and whoever has left. */
  username?: string | null;
  text: string;
  at: number;
}

/** One list with everything that this person may read, the oldest first. */
export interface ChatView {
  messages: ChatMessageView[];
  read: ChatChannel[];
  /** Whom they can write to now. The first one is where a message goes unless they choose. */
  write: ChatChannel[];
  closed: ChatClosed | null;
}

export interface PlayerTargetView {
  id: string;
  name: string;
  seatNo: number;
}

export interface VoteResultView {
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

export interface NightAttackView {
  targetId: string;
  source: string;
  blockedBy?: string;
  convertedTo?: string;
  delayed?: boolean;
}

export interface NightResolvedView {
  attacks: NightAttackView[];
  deaths: string[];
  saved: Array<{ targetId: string; by: string }>;
  changes: Array<{ playerId: string; from: string; to: string; reason: string }>;
  notes: Array<{ en: string; th: string }>;
  inspected: Array<{ actorId: string; targetId: string; resultEn: string; resultTh: string; tone: 'danger' | 'safe' | 'neutral' }>;
}

export interface LogEntry {
  id: string;
  at: number;
  type: string;
  detail?: Record<string, unknown>;
}

export interface ModeratorPlayerView {
  id: string;
  name: string;
  username?: string | null;
  seatNo: number;
  connected: boolean;
  /** Where the player's own picture is, for `/api/avatars/:id`. */
  avatar?: string | null;
  voiceMuted: boolean;
  lastSeenAt?: number;
  /** When their seat is given up, unless they come back. Null while it does not wait for them. */
  awayUntil?: number | null;
  /** Their screen is locked, or shows something else. */
  asleep?: boolean;
  language: Language;
  alive: boolean;
  /** Gave up their seat after they had died or the game was over. */
  left?: boolean;
  ready: boolean;
  role: string | null;
  roleNameEn: string | null;
  roleNameTh: string | null;
  /** The card they were dealt, which may have become another one since. */
  dealtKey?: string;
  isBanished: boolean;
  isSilenced: boolean;
}

export interface ModeratorNightActionView {
  actorId: string;
  actorName: string;
  targetId: string | null;
  targetIds: string[];
  choice?: string;
  text?: string;
  targetName: string | null;
}

export interface ModeratorNightStepView {
  id: string;
  index: number;
  roleKey: string;
  kind: string;
  labelEn: string;
  labelTh: string;
  scriptEn: string;
  scriptTh: string;
  actorIds: string[];
  actorNames: string[];
  legalTargets: string[];
  legalTargetNames: string[];
  status: 'waiting' | 'done' | 'skipped';
  noteOnly?: boolean;
  pickCount: number;
  identify: boolean;
  packDouble: boolean;
  alphaCanConvert: boolean;
  packBlocked: boolean;
  submittedCount: number;
  actorCount: number;
  actions: ModeratorNightActionView[];
}

export interface ModeratorNightView {
  steps: ModeratorNightStepView[];
  currentIndex: number;
  currentStepId: string | null;
  packTargets: string[];
  packTargetNames: string[];
  resolved: NightResolvedView | null;
  confirmed: boolean;
}

export interface ModeratorNominationView {
  id: string;
  nomineeId: string;
  nomineeName: string;
  nominatorId: string;
  nominatorName: string;
  seconderId: string | null;
  seconderName: string | null;
  status: string;
  /** How the vote stands, or ended. A Mayor counts twice. */
  tally: { live: number; die: number; total: number };
  votes: Record<string, 'live' | 'die'>;
  voteWeights: Record<string, number>;
  result: VoteResultView | null;
  eligibleVoters: Array<{ id: string; name: string; hasVoted: boolean; voteWeight: number }>;
}

/** The vote to end the day early. */
export interface EndDayVoteView {
  votes: number;
  needed: number;
}

export interface ModeratorDayView {
  endVote: EndDayVoteView & { names: string[] };
  timerEndsAt: number | null;
  remainingMs: number;
  timerTotalMs: number;
  paused: boolean;
  nomination: ModeratorNominationView | null;
  nominationDeadline: number | null;
  voteDeadline: number | null;
  doubleElimination: boolean;
  banishedPlayerId: string | null;
  banishedPlayerName: string | null;
  silencedPlayerId: string | null;
  silencedPlayerName: string | null;
  lastVoteResult: VoteResultView | null;
}

/** Which turn of the night is open, without saying whose choice it waits for. */
export interface NightProgressView {
  stepIndex: number;
  stepCount: number;
  labelEn: string;
  labelTh: string;
}

export interface ModeratorView {
  role: 'moderator';
  roomCode: string;
  /** Missing or null when the server has no voice service. */
  voice?: VoiceView | null;
  chat?: ChatView | null;
  phase: Phase;
  round: number;
  status: string;
  settings: GameSettings;
  players: ModeratorPlayerView[];
  reconnectRequests: Array<{ id: string; name: string; language: Language; createdAt: number }>;
  roleCounts: Record<string, number>;
  amulet: {
    holderId: string;
    holderName: string;
    previousHolders: string[];
    destroyed: boolean;
    attacked: boolean;
  } | null;
  lovers: [string, string] | null;
  cultMemberIds: string[];
  pendingVampireKill: { targetId: string; targetName: string } | null;
  pendingHunterShot: { hunterId: string; hunterName: string } | null;
  dawn: DawnSummaryView | null;
  night: ModeratorNightView | null;
  /** Only in a game that runs itself, where `night` and everything else that is secret stays empty. */
  progress?: NightProgressView | null;
  letter?: string | null;
  day: ModeratorDayView | null;
  winner: string | null;
  winners: string[];
  winnerPlayerIds: string[];
  endedReason: string | null;
  endedReasonEn: string | null;
  endedReasonTh: string | null;
  log: LogEntry[];
  canUndo: boolean;
  history: Array<{ id: number; seq: number; round: number; phase: string; label: string; at: number }>;
  spectators: Array<{ id: string; name: string; username?: string | null; connected: boolean; access: RoleAccess }>;
  awards: AwardView[];
  voteOut: VoteOutView | null;
  dayDeaths: DayDeathView[];
}

export interface PlayerSelfView {
  id: string;
  name: string;
  /** Of their account. Null for a guest. */
  username?: string | null;
  seatNo: number;
  alive: boolean;
  ready: boolean;
  roleKey: string | null;
  roleNameEn: string | null;
  roleNameTh: string | null;
  team: 'village' | 'wolf' | 'vampire' | 'solo' | null;
  descriptionEn: string | null;
  descriptionTh: string | null;
  isSilenced: boolean;
  isBanished: boolean;
  voteWeight: number;
}

export interface PlayerListEntryView {
  id: string;
  name: string;
  /** Of their account. Null for a guest. */
  username?: string | null;
  seatNo: number;
  connected: boolean;
  avatar?: string | null;
  lastSeenAt?: number;
  /** When their seat is given up, unless they come back. Null while it does not wait for them. */
  awayUntil?: number | null;
  alive: boolean;
  roleKey?: string | null;
  roleNameEn?: string | null;
  roleNameTh?: string | null;
}

export interface DawnPlayerView {
  id: string;
  name: string;
  username?: string | null;
  seatNo: number;
  roleKey?: string | null;
  roleNameEn?: string | null;
  roleNameTh?: string | null;
}

/** Why someone cannot talk in voice chat at the moment. */
export type VoiceSilence = 'muted' | 'spectator' | 'dead' | 'night' | 'quiet' | 'silenced' | 'away' | 'playing';

export interface VoiceView {
  on: boolean;
  silence: VoiceSilence | null;
}

/** Whether the moderator lets a spectator see every role. */
export type RoleAccess = 'pending' | 'approved' | 'denied';

export interface VoteOutView {
  id: string;
  at: number;
  round: number;
  /** Carries a role only when the viewer may know it. */
  player: DawnPlayerView;
  savedName: string | null;
  alsoDied: DawnPlayerView[];
  live: number;
  die: number;
}

/** Someone who died in daylight without a vote, such as the Hunter's target. */
export interface DayDeathView {
  id: string;
  at: number;
  round: number;
  cause: 'hunter' | 'other';
  /** Carries a role only when the viewer may know it. */
  player: DawnPlayerView;
  byName: string | null;
  alsoDied: DawnPlayerView[];
}

export interface DawnSummaryView {
  deaths: DawnPlayerView[];
  silenced: DawnPlayerView[];
  sentAway: DawnPlayerView[];
  doubleElimination: boolean;
}

export interface PlayerAllyView {
  id: string;
  name: string;
  username?: string | null;
  roleKey: string;
  roleNameEn: string;
  roleNameTh: string;
}

/** One member of the pack, as the others see them while they choose a victim together. */
export interface PackMemberView {
  id: string;
  name: string;
  /** Null while they have not chosen. To skip is to spare everyone tonight. */
  choice: 'hunt' | 'convert' | 'skip' | null;
  targets: Array<{ id: string; name: string }>;
}

export interface PlayerNightPromptView {
  stepId: string;
  kind: string;
  labelEn: string;
  labelTh: string;
  scriptEn: string;
  scriptTh: string;
  legalTargets: PlayerTargetView[];
  pickCount: number;
  identify: boolean;
  packDouble: boolean;
  alphaCanConvert: boolean;
  packBlocked: boolean;
  optional: boolean;
  submitted: boolean;
  submittedChoice: string | null;
  packTargets: Array<{ id: string; name: string }>;
  /** Everyone in the pack with their choice, during its hunt. Empty for all others. */
  pack: PackMemberView[];
  /** All of the pack have chosen, and the same. */
  packAgreed: boolean;
  canHeal: boolean;
  canKill: boolean;
  /** When the next role is called anyway. Null where the moderator decides that. */
  deadline?: number | null;
}

export interface PlayerNightResultView {
  round: number;
  live: boolean;
  inspected: Array<{ targetId: string; targetName: string; resultEn: string; resultTh: string; tone: 'danger' | 'safe' | 'neutral' }>;
}

interface PersonView {
  id: string;
  name: string;
  username?: string | null;
}

export interface PlayerNominationView {
  id: string;
  nominee: PersonView;
  nominator: PersonView;
  seconder: PersonView | null;
  status: string;
  myVote: 'live' | 'die' | null;
  votesCast: number;
  eligibleCount: number;
  myWeight: number;
}

export interface PlayerDayView {
  endVote: EndDayVoteView & { mine: boolean; open: boolean };
  timerEndsAt: number | null;
  remainingMs: number;
  timerTotalMs: number;
  paused: boolean;
  /** Only for a Martyr who could die in the nominee's place. */
  sacrifice: { offered: boolean } | null;
  canSpeak: boolean;
  canVote: boolean;
  canNominate: boolean;
  /** Until when they have to wait, because a nomination of theirs has just ended. */
  nominateAfter: number | null;
  canSecond: boolean;
  canVoteLive: boolean;
  canVoteDie: boolean;
  silenced: boolean;
  banished: boolean;
  nomination: PlayerNominationView | null;
  nominationDeadline: number | null;
  voteDeadline: number | null;
  doubleElimination: boolean;
  lastVoteResult: VoteResultView | null;
}

/** Nothing can happen until a Hunter has fired. */
export interface HunterShotView {
  /** Null while the roles of the dead are kept secret. */
  hunterName: string | null;
}

export interface PlayerPendingHunterView extends HunterShotView {
  canShoot: boolean;
  legalTargets: PlayerTargetView[];
  deadline?: number | null;
}

export interface PlayerGameOverView {
  winner: string | null;
  winners: string[];
  winnerPlayerIds: string[];
  endedReasonEn: string | null;
  endedReasonTh: string | null;
  awards: AwardView[];
  allRoles: Array<{
    id: string;
    name: string;
    username?: string | null;
    seatNo: number;
    alive: boolean;
    roleKey: string;
    roleNameEn: string;
    roleNameTh: string;
    /** The card they were dealt, which may have become another one since. */
    dealtKey: string;
  }>;
  log?: LogEntry[];
}

export interface NightWaitView {
  labelEn: string;
  labelTh: string;
  scriptEn: string;
  scriptTh: string;
}

export interface PlayerRoleEntry {
  en: string;
  th: string;
  team: 'village' | 'wolf' | 'vampire' | 'solo';
  descriptionEn: string;
  descriptionTh: string;
  count: number;
}

export interface PlayerView {
  role: 'player';
  roomCode: string;
  /** Missing or null when the server has no voice service. */
  voice?: VoiceView | null;
  chat?: ChatView | null;
  phase: Phase;
  round: number;
  settings: GameSettings;
  gameRoles: PlayerRoleEntry[];
  you: PlayerSelfView;
  players: PlayerListEntryView[];
  allies: PlayerAllyView[];
  dawn: DawnSummaryView | null;
  /** What the Ghost wrote tonight. Without a moderator to read it out, everyone finds it on their screen. */
  letter?: string | null;
  nightWait: NightWaitView | null;
  nightPrompt: PlayerNightPromptView | null;
  nightResult: PlayerNightResultView | null;
  day: PlayerDayView | null;
  pendingHunterShot: PlayerPendingHunterView | null;
  voteOut: VoteOutView | null;
  dayDeaths: DayDeathView[];
  game: PlayerGameOverView | null;
  /** When the moderator last reminded this player. Zero if never. */
  nudgedAt?: number;
  message: string | null;
}

export interface SpectatorView {
  role: 'spectator';
  roleAccess: RoleAccess;
  roomCode: string;
  /** Missing or null when the server has no voice service. */
  voice?: VoiceView | null;
  chat?: ChatView | null;
  phase: Phase;
  round: number;
  settings: GameSettings;
  players: PlayerListEntryView[];
  dawn: DawnSummaryView | null;
  /** What the Ghost wrote tonight. Without a moderator to read it out, everyone finds it on their screen. */
  letter?: string | null;
  night: NightProgressView | null;
  day: {
    endVote: EndDayVoteView;
    timerEndsAt: number | null;
    remainingMs: number;
    timerTotalMs: number;
    paused: boolean;
    nomination: {
      id: string;
      nomineeId: string;
      nomineeName: string;
      nominatorId: string;
      nominatorName: string;
      seconderId: string | null;
      seconderName: string | null;
      status: string;
      live: number;
      die: number;
      totalVotes: number;
      eligibleCount: number;
      result: VoteResultView | null;
    } | null;
    voteDeadline: number | null;
    lastVoteResult: VoteResultView | null;
    doubleElimination: boolean;
  } | null;
  pendingHunterShot: HunterShotView | null;
  voteOut: VoteOutView | null;
  dayDeaths: DayDeathView[];
  game: PlayerGameOverView | null;
}

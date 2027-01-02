// Everything the rest of the server may do with a game. The rules live in the files below.
export { shotDeadline, tickGame, turnDeadline } from './auto.js';
export { createDealtGame, validateRoleSetup } from './setup.js';
export { beginNight, canMarkReady, markPlayerReady, startDay } from './phases.js';
export { advanceNightStep, confirmNight, setNightDeaths, submitNightAction } from './night/index.js';
export {
  castVote,
  endDay,
  endDayTally,
  extendDay,
  nominate,
  offerSacrifice,
  pauseDay,
  resolveVote,
  secondNomination,
  voteToEndDay,
} from './day.js';
export {
  hunterShoot,
  judgeTeenageWerewolf,
  overrideEndGame,
  leaveGame,
  overrideKickPlayer,
  overrideKill,
  overrideRevive,
  overrideSetRole,
} from './moderator.js';
export type { Outcome } from './outcome.js';

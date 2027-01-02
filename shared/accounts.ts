// What an account may be made of. The page says so while someone types, and the server
// checks it again.

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;
export const MAX_USERNAME = 16;

const GMAIL = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@(?:gmail|googlemail)\.com$/i;
const USERNAME = /^[a-z0-9_]{3,16}$/i;

export const isGmail = (email: string): boolean => GMAIL.test(email);
export const isUsername = (username: string): boolean => USERNAME.test(username);
export const isPassword = (password: string): boolean => password.length >= MIN_PASSWORD && password.length <= MAX_PASSWORD;

/** "Nick (username)" where only words fit. Guests have only the nickname. */
export const fullName = ({ name, username }: { name: string; username?: string | null }): string => (username ? `${name} (${username})` : name);

/** How someone did so far, and their place among everyone who finished a game. */
export interface AccountRecord {
  games: number;
  wins: number;
  rank: number;
  people: number;
  /** Null until they have finished a game. */
  profile: AccountProfile | null;
}

export type Side = 'village' | 'wolf' | 'solo';

export interface AccountProfile {
  /** Everyone who plays for neither of the two big sides counts as on their own. */
  sides: Record<Side, { games: number; wins: number }>;
  /** The role they were dealt most often. */
  topRole: { roleKey: string; games: number };
  /** Wins in a row, up to the last game, and the longest there ever was. */
  streak: number;
  bestStreak: number;
}

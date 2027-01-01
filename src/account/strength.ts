// How hard a password is to guess. Only advice: what the server asks for is its length.

/** 0 is too short to be allowed, 4 is strong. */
export type Strength = 0 | 1 | 2 | 3 | 4;

const COMMON = /^(?:pass(?:word)?|qwerty|asdf|iloveyou|letmein|welcome|admin|werewolf|moonlit|abc|123)/i;
const RUNS = '0123456789 9876543210 abcdefghijklmnopqrstuvwxyz qwertyuiop asdfghjkl zxcvbnm';

/** Whether it is mostly one run, such as 12345678 or abcdefgh. */
function isRun(password: string): boolean {
  const text = password.toLowerCase();
  let steps = 0;
  for (let at = 0; at < text.length - 1; at += 1) if (RUNS.includes(text.slice(at, at + 2))) steps += 1;
  return steps >= (text.length - 1) * 0.7;
}

/** `own` is what others may know: the username and the Gmail address. */
export function strengthOf(password: string, own: string[] = []): Strength {
  const length = Array.from(password).length;
  if (length < 8) return 0;
  const text = password.toLowerCase();
  const names = own.map((name) => name.trim().toLowerCase().split('@')[0]!).filter((name) => name.length >= 3);
  const easy = new Set(text).size < 5 || isRun(text) || COMMON.test(text) || names.some((name) => text.includes(name));
  if (easy) return length >= 16 && new Set(text).size >= 9 ? 2 : 1;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((kind) => kind.test(password)).length;
  const points = (length >= 12 ? 2 : 1) + (length >= 16 ? 1 : 0) + (kinds >= 3 ? 1 : 0);
  return Math.min(4, points) as Strength;
}

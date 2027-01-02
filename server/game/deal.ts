import { randomInt } from 'node:crypto';
import { isWolf } from './helpers.js';

/** What every finished game without a werewolf card adds to a player's chance of getting one: 2.5%. */
export const WOLF_PITY = 0.025;

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/**
 * Each seat's chance of a werewolf card. The cards stay the same in number, so what
 * the unlucky gain is taken from the others, and equal waits mean equal chances.
 */
export function wolfChances(wolves: number, waits: number[]): number[] {
  const fair = wolves / waits.length;
  const average = waits.reduce((sum, wait) => sum + wait, 0) / waits.length;
  const shifts = waits.map((wait) => (wait - average) * WOLF_PITY);
  // However long someone waits, nobody becomes a sure wolf or a sure villager.
  const room = (shift: number) => (shift < 0 ? fair : 1 - fair) * 0.9;
  const scale = Math.min(1, ...shifts.filter(Boolean).map((shift) => room(shift) / Math.abs(shift)));
  return shifts.map((shift) => fair + shift * scale);
}

/** Draws that many seats, each with exactly its own chance. */
function drawWolves(wolves: number, waits: number[]): Set<number> {
  const chances = wolfChances(wolves, waits);
  const order = shuffle(chances.map((_, seat) => seat));
  // Lay the chances end to end in a random order, and mark them at steps of one from a random start.
  let mark = randomInt(0, 2 ** 47) / 2 ** 47;
  let end = 0;
  const drawn = new Set<number>();
  order.forEach((seat, index) => {
    // The last one closes at the whole number, whatever rounding left over.
    end = index === order.length - 1 ? wolves : end + chances[seat]!;
    if (mark < end) {
      drawn.add(seat);
      mark += 1;
    }
  });
  return drawn;
}

/** One card per seat. `waits` counts each seat's games since their last werewolf card. */
export function dealRoles(deck: string[], waits: number[]): string[] {
  const wolfCards = shuffle(deck.filter(isWolf));
  const otherCards = shuffle(deck.filter((role) => !isWolf(role)));
  const wolves = drawWolves(wolfCards.length, waits);
  return waits.map((_, seat) => (wolves.has(seat) ? wolfCards : otherCards).pop()!);
}

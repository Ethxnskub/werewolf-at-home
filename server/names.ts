const MAX_NAME = 24;
/** Characters nobody can see, which would leave a seat without a name or turn the text around it. */
const INVISIBLE = /[\p{Cc}\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/gu;

/** A name as the table will see it. Empty when nothing of it is left. */
export function readName(value: unknown): string {
  if (typeof value !== 'string') return '';
  const clean = value.replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(clean).slice(0, MAX_NAME).join('').trim();
}

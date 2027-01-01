/** What came of something a player or the moderator tried. */
export interface Outcome {
  ok: boolean;
  /** Why it was refused, shown to whoever tried. */
  error?: string;
}

export const DONE: Outcome = Object.freeze({ ok: true });

export function refuse(error: string): Outcome {
  return { ok: false, error };
}

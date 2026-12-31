/** How long each part of the day lasts, in seconds. The moderator picks these per room. */
export interface GameTimers {
  day: number;
  nomination: number;
  vote: number;
}

export const DEFAULT_TIMERS: GameTimers = { day: 600, nomination: 45, vote: 60 };

export const TIMER_CHOICES: Record<keyof GameTimers, number[]> = {
  day: [120, 180, 300, 420, 600, 900, 1200, 1800],
  nomination: [15, 30, 45, 60, 90, 120],
  vote: [15, 30, 45, 60, 90, 120, 180],
};

/** Games dealt before timers could be chosen have none stored. */
export function timerMs(settings: { timers?: GameTimers }, timer: keyof GameTimers): number {
  return (settings.timers ?? DEFAULT_TIMERS)[timer] * 1000;
}

/** Keeps only choices the lobby offers. */
export function parseTimers(raw: unknown): Partial<GameTimers> {
  if (!raw || typeof raw !== 'object') return {};
  const timers: Partial<GameTimers> = {};
  for (const key of Object.keys(TIMER_CHOICES) as Array<keyof GameTimers>) {
    const value = (raw as Record<string, unknown>)[key];
    if (typeof value === 'number' && TIMER_CHOICES[key].includes(value)) timers[key] = value;
  }
  return timers;
}

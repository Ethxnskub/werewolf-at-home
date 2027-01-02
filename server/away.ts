import { timerMs } from '../shared/timers.js';
import type { PlayerRecord, RoomRecord } from './store.js';

/** A locked phone is not a lost one: it often lies on the table while everyone talks. */
export const HIDDEN_WAIT_MS = Number(process.env.HIDDEN_WAIT_MS ?? 15 * 60 * 1000);

/** When the seat of someone who is away is given up. Null while it does not wait for anyone. */
export function awayUntil({ awaySince, page }: PlayerRecord, room: RoomRecord): number | null {
  if (awaySince === 0) return null;
  const patience = timerMs(room, 'away');
  return awaySince + (page === 'hidden' ? Math.max(patience, HIDDEN_WAIT_MS) : patience);
}

import type { Server, Socket } from 'socket.io';
import type { Outcome } from '../game/engine.js';
import { isAutomatic } from '../game/helpers.js';
import type { GameState } from '../game/types.js';
import { broadcastRoom, readSocketAuth, type SocketAuth } from '../realtime.js';
import { getRoomById, loadGameForRoom, saveGameState, stageSnapshot, type RoomRecord } from '../store.js';

/** What a phone gets back for an action. */
export type Reply = { ok: boolean; error?: string } & Record<string, unknown>;

export type ActionData = Record<string, unknown>;

/** Runs one action. Returning nothing means it worked. */
export type Handler = (data: ActionData) => Promise<Reply | void>;

/** Stops an action, with a reason for whoever tried it. */
export class Rejected extends Error {}

export function reject(reason: string): never {
  throw new Rejected(reason);
}

/**
 * What a moderator decides, and a game that runs itself does not leave to one: they may be
 * playing. Pausing, more time, removing someone and stopping the game stay possible.
 */
const REFEREE = new Set(['night.next', 'night.setDeaths', 'night.confirm', 'vote.resolve', 'day.end', 'history.restore', 'moderator.override']);

export function refuseReferee(state: GameState | undefined): void {
  if (state && isAutomatic(state)) reject('This game runs by itself.');
}

/** Who is acting, and in which room. */
interface Turn {
  auth: SocketAuth;
  room: RoomRecord;
  data: ActionData;
  /** Loads the game, or rejects the action when none is running. */
  loadGame: () => Promise<GameState>;
}

export interface HandlerContext {
  io: Server;
  socket: Socket;
  /** An action that checks for itself who is asking. */
  handle: (event: string, run: Handler) => void;
  /** An action for anyone in the room. */
  member: (event: string, run: (turn: Turn) => Promise<Reply | void>) => void;
  moderator: (event: string, run: (turn: Turn) => Promise<Reply | void>) => void;
  /** An action for someone with a seat in the game. */
  player: (event: string, run: (turn: Turn & { playerId: string }) => Promise<Reply | void>) => void;
}

export function createHandlerContext(io: Server, socket: Socket, handle: HandlerContext['handle']): HandlerContext {
  const member: HandlerContext['member'] = (event, run) =>
    handle(event, async (data) => {
      const auth = readSocketAuth(socket) ?? reject('Not authenticated.');
      const room = (await getRoomById(auth.roomId)) ?? reject('Room not found.');
      const loadGame = async () => (await loadGameForRoom(room.id)) ?? reject('There is no active game.');
      return run({ auth, room, data, loadGame });
    });
  return {
    io,
    socket,
    handle,
    member,
    moderator: (event, run) =>
      member(event, async (turn) => {
        if (turn.auth.role !== 'moderator') reject('Only the moderator can do that.');
        if (REFEREE.has(event)) refuseReferee(await loadGameForRoom(turn.room.id));
        return run(turn);
      }),
    player: (event, run) =>
      member(event, async (turn) => {
        const { role, playerId } = turn.auth;
        if (role !== 'player' || !playerId) return reject('Only a player can do that.');
        return run({ ...turn, playerId });
      }),
  };
}

/** Saves the game and shows it to everyone. */
export async function commitState(io: Server, state: GameState): Promise<void> {
  state.updatedAt = Date.now();
  await saveGameState(state);
  await broadcastRoom(io, state.roomId);
}

/** Changes the game, with a point to undo to, unless the rules refuse it. */
export async function play<T extends Outcome | void>(io: Server, state: GameState, change: () => T): Promise<T> {
  stageSnapshot(state);
  const outcome = change();
  if (outcome && !outcome.ok) reject(outcome.error ?? 'Action rejected.');
  await commitState(io, state);
  return outcome;
}

export function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function asStringArray(value: unknown): string[] | undefined {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined;
}

import { randomUUID } from 'node:crypto';
import {
  beginNight,
  canMarkReady,
  createDealtGame,
  judgeTeenageWerewolf,
  markPlayerReady,
  overrideEndGame,
  leaveGame,
  overrideKill,
  overrideRevive,
  overrideSetRole,
  validateRoleSetup,
  type Outcome,
} from '../game/engine.js';
import type { GameState } from '../game/types.js';
import { freeName } from '../names.js';
import { broadcastRoom, showOut } from '../realtime.js';
import {
  deleteSnapshotsFrom,
  listPlayers,
  listSnapshots,
  listSpectators,
  loadGameForRoom,
  loadSnapshot,
  loadWolfWaits,
  reopenLobby,
  replaceLoadedGame,
  resetSpectatorAccess,
  saveGameState,
  saveNewGame,
  seatSpectator,
  updateRoomSettings,
  vacateSeat,
} from '../store.js';
import { asString, asStringArray, commitState, play, reject, type ActionData, type HandlerContext, type Reply } from './context.js';

function parseRoleCounts(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return Object.fromEntries(Object.entries(raw).map(([roleKey, value]) => [roleKey, Number(value)]));
}

const asBoolean = (value: unknown): boolean | undefined => (typeof value === 'boolean' ? value : undefined);

/** What the moderator may change by hand. Each one can be undone. */
const OVERRIDES: Record<string, (state: GameState, data: ActionData) => Outcome> = {
  kill: (state, data) => overrideKill(state, requirePlayerId(data)),
  revive: (state, data) => overrideRevive(state, requirePlayerId(data)),
  setRole: (state, data) => overrideSetRole(state, requirePlayerId(data), asString(data.roleKey) || reject('A role is required.')),
  teenage: (state, data) => judgeTeenageWerewolf(state, requirePlayerId(data), Boolean(data.said)),
  endGame: (state, data) => overrideEndGame(state, asString(data.winner) || reject('A winner is required.')),
};

function requirePlayerId(data: ActionData): string {
  return asString(data.playerId) || reject('A player is required.');
}

export function registerGameHandlers({ io, moderator, player }: HandlerContext): void {
  /** Goes back to an earlier point, and forgets everything after it. */
  async function restore(state: GameState, point: { id: number; seq: number } | undefined, missing: string): Promise<Reply> {
    const previous = (point && (await loadSnapshot(state.id, point.id))) || reject(missing);
    previous.updatedAt = Date.now();
    // Whoever was removed since then has no seat to come back to.
    const seated = new Set((await listPlayers(previous.roomId)).map(({ id }) => id));
    for (const { id } of [...previous.players]) if (!seated.has(id)) leaveGame(previous, id);
    replaceLoadedGame(state, previous);
    await saveGameState(previous);
    await deleteSnapshotsFrom(state.id, point!.seq);
    await broadcastRoom(io, previous.roomId);
    return { ok: true, phase: previous.phase, round: previous.round };
  }

  moderator('game.start', async ({ room, data }) => {
    const running = room.status !== 'LOBBY' ? room.status : (await loadGameForRoom(room.id))?.phase;
    if (running && running !== 'LOBBY') reject('This game has already started.');
    const roleCounts = parseRoleCounts(data.roleCounts) ?? reject('Role counts are required.');
    const players = await listPlayers(room.id);
    if (players.length < 5 || players.length > 20) reject('A game needs between 5 and 20 players.');
    const wanted = (data.settings ?? {}) as ActionData;
    const { revealOnDeath, amuletOn, auto, timers } =
      (await updateRoomSettings(room.id, {
        revealOnDeath: asBoolean(wanted.revealOnDeath),
        amuletOn: asBoolean(wanted.amuletOn),
        auto: asBoolean(wanted.auto),
      })) ?? room;
    const problem = validateRoleSetup(players.length, roleCounts);
    if (problem) reject(problem);
    const state = createDealtGame({
      gameId: randomUUID(),
      roomId: room.id,
      roomCode: room.code,
      players: players.map(({ id, name, seatNo, connected, language, tokenHash, accountId, username }) => ({
        id,
        name,
        seatNo,
        connected,
        language,
        tokenHash,
        accountId,
        username,
      })),
      roleCounts,
      settings: { revealOnDeath, amuletOn, auto, timers },
      wolfWaits: await loadWolfWaits(players),
    });
    await saveNewGame(state);
    await broadcastRoom(io, room.id);
    return { ok: true, gameId: state.id, phase: state.phase };
  });

  player('player.ready', async ({ loadGame, playerId }) => {
    const state = await loadGame();
    const self = state.players.find((entry) => entry.id === playerId) ?? reject('You are not part of this game.');
    // Phones repeat this until they see it recorded, so a repeat is not an error.
    if (self.ready) return { ok: true, phase: state.phase };
    if (!canMarkReady(state)) reject('The game is not dealing.');
    if (state.phase === 'DEALING') {
      await play(io, state, () => markPlayerReady(state, playerId));
    } else {
      // Looking at a card late is not a step the moderator would want to undo.
      markPlayerReady(state, playerId);
      await commitState(io, state);
    }
    return { ok: true, phase: state.phase };
  });

  moderator('game.beginNight', async ({ loadGame }) => {
    const state = await loadGame();
    if (state.phase !== 'DEALING') reject('The game is not dealing.');
    await play(io, state, () => beginNight(state, 1));
    return { ok: true, phase: state.phase };
  });

  moderator('history.restore', async ({ loadGame, data }) => {
    const state = await loadGame();
    const id = Number(data.snapshotId);
    if (!Number.isFinite(id)) reject('Choose a history point.');
    const point = (await listSnapshots(state.id, 500)).find((entry) => entry.id === id);
    return restore(state, point, 'That history point is gone.');
  });

  moderator('moderator.override', async ({ loadGame, data }) => {
    const state = await loadGame();
    const action = asString(data.action) || reject('An override action is required.');
    if (action === 'undo') return restore(state, (await listSnapshots(state.id, 1))[0], 'Nothing to undo');
    const override = (Object.hasOwn(OVERRIDES, action) && OVERRIDES[action]) || reject('Unknown override action.');
    await play(io, state, () => override(state, data));
    return { ok: true, phase: state.phase };
  });

  // Everyone keeps their seat, and watchers go on watching until they are given one.
  moderator('game.toLobby', async ({ room, loadGame }) => {
    await reopenLobby(await loadGame(), [resetSpectatorAccess(room.id)]);
    await broadcastRoom(io, room.id);
    return { ok: true, phase: 'LOBBY' };
  });

  moderator('game.playAgain', async ({ room, loadGame, data }) => {
    const state = await loadGame();
    if (state.phase !== 'ENDED') reject('The game has not ended yet.');
    const records = await listPlayers(room.id);
    const players = state.players
      .filter(({ left }) => !left)
      .sort((a, b) => a.seatNo - b.seatNo)
      .map(({ id, name, tokenHash, ...before }, index) => {
        const { connected, language, accountId, username } = records.find((record) => record.id === id) ?? before;
        return { id, name, seatNo: index + 1, connected, language, tokenHash, accountId, username };
      });
    const joining = new Set(asStringArray(data.spectatorIds));
    const newcomers = joining.size > 0 ? (await listSpectators(room.id)).filter(({ id }) => joining.has(id)) : [];
    const taken = new Set([...players, ...records].map(({ name }) => name.toLowerCase()));
    const replaced: typeof players = [];
    const seating = newcomers.flatMap((spectator) => {
      // Someone who dropped out and came back under another name gets their own seat, and no role is added for them.
      const before = asString((data.replacing as ActionData | undefined)?.[spectator.id]);
      const gone = before === undefined ? undefined : (players.find(({ id }) => id === before) ?? reject('Player not found.'));
      if (gone?.connected) reject('That player is here again.');
      if (gone) {
        players.splice(players.indexOf(gone), 1);
        taken.delete(gone.name.toLowerCase());
        replaced.push(gone);
      }
      const name = freeName(spectator.name, taken);
      const seatNo = gone?.seatNo ?? Math.max(0, ...players.map((entry) => entry.seatNo)) + 1;
      const { id, language, tokenHash, accountId, username } = spectator;
      players.push({ id, name, seatNo, connected: true, language, tokenHash, accountId, username });
      return [...(gone ? vacateSeat(room.id, gone.id) : []), ...seatSpectator(spectator, name, seatNo)];
    });
    players.sort((a, b) => a.seatNo - b.seatNo);
    const roleCounts = parseRoleCounts(data.roleCounts) ?? { ...state.roleCounts };
    const problem = validateRoleSetup(players.length, roleCounts);
    if (problem) reject(problem);
    const next = createDealtGame({
      gameId: randomUUID(),
      roomId: room.id,
      roomCode: room.code,
      players,
      roleCounts,
      settings: { ...state.settings, timers: room.timers },
      wolfWaits: await loadWolfWaits(players),
    });
    await saveNewGame(next, state, [...seating, resetSpectatorAccess(room.id)]);
    for (const player of replaced) showOut(io, room.id, player);
    await broadcastRoom(io, room.id);
    return { ok: true, gameId: next.id, phase: next.phase };
  });
}

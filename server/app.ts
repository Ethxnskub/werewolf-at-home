import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { createHash, randomUUID } from 'node:crypto';
import type { Server } from 'socket.io';
import { ROOM_CODE_LENGTH } from '../shared/constants.js';
import type { RoleAccess } from '../shared/views.js';
import type { Language } from './game/types.js';
import {
  createPlayer,
  createReconnectRequest,
  createRoom,
  createSpectator,
  findPlayerByName,
  getAvatar,
  getPlayerByToken,
  getReconnectRequest,
  getRoomByCode,
  getSpectatorByToken,
  hasSnapshot,
  listPlayers,
  listReconnectRequests,
  listSnapshots,
  listSpectators,
  loadGameForRoom,
  loadRoomSnapshot,
  loadStats,
  markStalePlayersOffline,
  parseAvatar,
  pruneExpiredRooms,
  removeResult,
  setAvatar,
  touchModerator,
  touchPlayerPresence,
  touchSpectator,
  type RoomRecord,
  type RoomSnapshot,
} from './store.js';
import {
  buildLobbyModeratorView,
  buildLobbyPlayerView,
  buildModeratorView,
  buildPlayerView,
} from './views.js';
import { buildSpectatorView } from './views/spectator.js';
import { broadcastRoom, buildView, type SocketAuth } from './realtime.js';
import { createActionDispatcher, tickState } from './socketHandlers.js';
import { hasModeratorSocket } from './socketSupport.js';
import { db, StorageNotConfiguredError } from './db.js';
import { createVoiceTicket, openMicrophone, syncVoice } from './voice.js';
import { createPollCapture, createRequestSocket } from './httpTransport.js';
import {
  createModeratorSession,
  revokeModeratorSession,
  verifyModeratorPassword,
  verifyModeratorSession,
  verifySecret,
} from './auth.js';

const MODERATOR_GRACE_MS = Number(process.env.MODERATOR_GRACE_MS ?? 15 * 1000);
const PLAYER_STALE_MS = Number(process.env.PLAYER_STALE_MS ?? 15 * 1000);
/** Often enough that one missed update never makes someone look gone. */
const PRESENCE_WRITE_MS = Math.min(5000, PLAYER_STALE_MS / 3, MODERATOR_GRACE_MS / 3);

function normalizeCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, ROOM_CODE_LENGTH);
}

function parseLanguage(value: unknown): Language {
  return value === 'th' ? 'th' : 'en';
}

function parseName(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function route(handler: (req: Request, res: Response) => Promise<void> | void): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res)).catch(next);
  };
}

function readModeratorToken(req: Request): string | undefined {
  const header = req.header('x-moderator-session');
  if (header && header.trim()) return header.trim();
  const authorization = req.header('authorization');
  if (authorization && authorization.toLowerCase().startsWith('bearer ')) {
    const token = authorization.slice(7).trim();
    return token || undefined;
  }
  return undefined;
}

function readTransportCredentials(req: Request) {
  return {
    moderatorSession: readModeratorToken(req),
    playerToken: req.header('x-player-token')?.trim() || undefined,
    spectatorToken: req.header('x-spectator-token')?.trim() || undefined,
  };
}

type ResolvedAuth =
  | { ok: true; auth: SocketAuth; room: RoomRecord; snapshot: RoomSnapshot }
  | { ok: false; status: number; error: string; playerId?: string };

/** Loads the room and finds out who is asking, in one trip to the database. */
async function resolveTransportAuth(req: Request, code: string): Promise<ResolvedAuth> {
  if (!code) return { ok: false, status: 400, error: 'room_code_required' };
  const { moderatorSession, playerToken, spectatorToken } = readTransportCredentials(req);
  const snapshot = await loadRoomSnapshot(code, moderatorSession);
  if (!snapshot || snapshot.room.expiresAt <= Date.now()) return { ok: false, status: 404, error: 'not_found' };
  const { room } = snapshot;
  const as = (auth: Pick<SocketAuth, 'role' | 'playerId' | 'spectatorId'>): ResolvedAuth => ({
    ok: true,
    auth: { roomId: room.id, code: room.code, ...auth },
    room,
    snapshot,
  });

  if (moderatorSession) {
    if ((snapshot.sessionExpiresAt ?? 0) > Date.now()) return as({ role: 'moderator' });
    // Also clears the session away once it has expired.
    await verifyModeratorSession(moderatorSession);
    return { ok: false, status: 401, error: 'unauthorized' };
  }

  const token = playerToken ?? spectatorToken;
  if (!token) return { ok: false, status: 401, error: 'unauthorized' };
  const player = snapshot.players.find((entry) => verifySecret(token, entry.tokenHash));
  if (playerToken) {
    return player ? as({ role: 'player', playerId: player.id }) : { ok: false, status: 403, error: 'player_removed' };
  }
  const spectator = snapshot.spectators.find((entry) => verifySecret(token, entry.tokenHash));
  if (spectator) return as({ role: 'spectator', spectatorId: spectator.id });
  // The moderator added this watcher to the next game: same token, now a player.
  return player
    ? { ok: false, status: 403, error: 'spectator_promoted', playerId: player.id }
    : { ok: false, status: 403, error: 'spectator_removed' };
}

/**
 * Notes that someone is here. Phones report in every second, but nobody counts as
 * gone for many seconds, so most of those reports need no write.
 */
async function touchPresence(auth: SocketAuth, snapshot: RoomSnapshot): Promise<void> {
  const now = Date.now();
  const due = (seenAt: number) => now - seenAt >= PRESENCE_WRITE_MS;
  if (auth.role === 'moderator') {
    if (due(snapshot.moderatorSeenAt)) await touchModerator(auth.roomId);
    const cutoff = now - PLAYER_STALE_MS;
    const gone = snapshot.players.filter((player) => player.connected && player.lastSeenAt < cutoff);
    if (gone.length > 0) {
      await markStalePlayersOffline(auth.roomId, cutoff);
      for (const player of gone) player.connected = false;
    }
    return;
  }
  if (auth.role === 'spectator') {
    const spectator = snapshot.spectators.find((entry) => entry.id === auth.spectatorId);
    if (spectator && due(spectator.lastSeenAt)) await touchSpectator(spectator.id);
    return;
  }
  const player = snapshot.players.find((entry) => entry.id === auth.playerId);
  if (player && (!player.connected || due(player.lastSeenAt))) {
    await touchPlayerPresence(player.id);
    player.connected = true;
    player.lastSeenAt = now;
  }
}

/**
 * An absent moderator never closes the room: a locked phone or a background tab
 * also stops polling. Rooms end only on `room.leave` or when they expire.
 */
function isModeratorAway(io: Server, auth: SocketAuth, snapshot: RoomSnapshot): boolean {
  if (auth.role === 'moderator' || hasModeratorSocket(io, auth.roomId)) return false;
  return Date.now() - snapshot.moderatorSeenAt > MODERATOR_GRACE_MS;
}

/**
 * Names a view by its content, so a phone that already has it can be told that
 * nothing changed. Leaves out what moves by itself: the phone counts a running
 * timer down on its own, and only shows when someone was last seen once they left.
 */
function viewVersion(view: unknown): string {
  const json = JSON.stringify(view, function (this: { paused?: boolean; connected?: boolean }, key, value: unknown) {
    if (key === 'remainingMs' && !this.paused) return undefined;
    if (key === 'lastSeenAt' && this.connected) return undefined;
    return value;
  });
  return createHash('sha1').update(json).digest('base64url');
}

export function installApp(app: express.Express, io: Server): void {
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
    next();
  });
  app.use(express.json());

  const requireModerator: RequestHandler = (req, res, next) => {
    void (async () => {
      try {
        if (!(await verifyModeratorSession(readModeratorToken(req)))) {
          res.status(403).json({ error: 'forbidden' });
          return;
        }
        next();
      } catch (error) {
        next(error);
      }
    })();
  };

  app.get(
    '/api/health',
    route(async (_req, res) => {
      await db.execute('SELECT 1');
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/rooms/:code',
    route(async (req, res) => {
      const code = normalizeCode(req.params.code);
      const snapshot = code.length === ROOM_CODE_LENGTH ? await loadRoomSnapshot(code) : undefined;
      if (!snapshot || snapshot.room.expiresAt <= Date.now()) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const { room, state: game, players } = snapshot;
      res.json({
        code: room.code,
        phase: game ? game.phase : 'LOBBY',
        joinable: !game,
        started: Boolean(game),
        playerCount: players.length,
      });
    }),
  );

  const sendStats = async (res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await loadStats());
  };

  app.get('/api/stats', requireModerator, route((_req, res) => sendStats(res)));

  // Anyone seated in a room, or watching it, may see the group's leaderboard.
  app.get(
    '/api/rooms/:code/stats',
    route(async (req, res) => {
      const resolved = await resolveTransportAuth(req, normalizeCode(req.params.code));
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }
      await sendStats(res);
    }),
  );

  app.delete(
    '/api/stats/games/:id',
    requireModerator,
    route(async (req, res) => {
      if (await removeResult(req.params.id)) res.json({ ok: true });
      else res.status(404).json({ error: 'not_found' });
    }),
  );

  app.post(
    '/api/rooms',
    requireModerator,
    route(async (req, res) => {
      const body = (req.body ?? {}) as { revealOnDeath?: unknown; amuletOn?: unknown };
      // Serverless instances have no background timer, so expired rooms are cleared here.
      await pruneExpiredRooms().catch((error: unknown) => console.error(error));
      const { room } = await createRoom({
        revealOnDeath: body.revealOnDeath === undefined ? undefined : Boolean(body.revealOnDeath),
        amuletOn: body.amuletOn === undefined ? undefined : Boolean(body.amuletOn),
      });
      res.status(201).json({
        code: room.code,
        roomCode: room.code,
        expiresAt: room.expiresAt,
      });
    }),
  );

  app.post(
    '/api/rooms/:code/join',
    route(async (req, res) => {
      const code = normalizeCode(req.params.code);
      const body = (req.body ?? {}) as { name?: unknown; language?: unknown };
      const name = parseName(body.name);
      if (!name) {
        res.status(400).json({ error: 'name_required' });
        return;
      }
      const snapshot = await loadRoomSnapshot(code);
      if (!snapshot) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const { room, state: game, players } = snapshot;
      if (game && game.phase !== 'LOBBY') {
        // A player who lost their session asks for their seat back; anyone else watches.
        const seated = players.some((player) => player.name.trim().toLowerCase() === name.toLowerCase());
        res.status(409).json({ error: seated ? 'name_taken' : 'already_started' });
        return;
      }
      if (players.length >= 20) {
        res.status(409).json({ error: 'room_full' });
        return;
      }
      try {
        const { player, token } = await createPlayer(room.id, name, parseLanguage(body.language));
        res.status(201).json({
          playerId: player.id,
          token,
          code: room.code,
          seatNo: player.seatNo,
        });
      } catch (error) {
        if (error instanceof Error && error.message === 'NAME_TAKEN') {
          res.status(409).json({ error: 'name_taken' });
          return;
        }
        if (error instanceof Error && error.message === 'Player name is required.') {
          res.status(400).json({ error: 'name_required' });
          return;
        }
        throw error;
      }
    }),
  );

  app.post(
    '/api/rooms/:code/spectate',
    route(async (req, res) => {
      const code = normalizeCode(req.params.code);
      const body = (req.body ?? {}) as { name?: unknown; language?: unknown };
      const room = await getRoomByCode(code);
      if (!room) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const game = await loadGameForRoom(room.id);
      if (!game || game.phase === 'LOBBY') {
        res.status(409).json({ error: 'not_started' });
        return;
      }
      const { spectator, token } = await createSpectator(
        room.id,
        parseName(body.name),
        parseLanguage(body.language),
      );
      await broadcastRoom(io, room.id);
      res.status(201).json({ spectatorId: spectator.id, token, code: room.code, name: spectator.name });
    }),
  );

  app.post(
    '/api/rooms/:code/session',
    route(async (req, res) => {
      const code = normalizeCode(req.params.code);
      const body = (req.body ?? {}) as {
        moderatorSession?: unknown;
        playerToken?: unknown;
        spectatorToken?: unknown;
      };
      const room = await getRoomByCode(code);
      if (!room) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const bodySession = typeof body.moderatorSession === 'string' ? body.moderatorSession.trim() : '';
      const moderatorSession = readModeratorToken(req) ?? (bodySession || undefined);
      const playerToken = typeof body.playerToken === 'string' ? body.playerToken.trim() : '';
      const spectatorToken = typeof body.spectatorToken === 'string' ? body.spectatorToken.trim() : '';

      let role: 'moderator' | 'player' | 'spectator' | null = null;
      let playerId: string | undefined;
      let roleAccess: RoleAccess = 'pending';
      if (moderatorSession && (await verifyModeratorSession(moderatorSession))) {
        role = 'moderator';
      } else if (playerToken) {
        const player = await getPlayerByToken(room.id, playerToken);
        if (player) {
          role = 'player';
          playerId = player.id;
        }
      } else if (spectatorToken) {
        const spectator = await getSpectatorByToken(room.id, spectatorToken);
        if (spectator) {
          role = 'spectator';
          roleAccess = spectator.roleAccess;
        }
      }
      if (!role) {
        res.status(401).json({ error: 'unauthorized' });
        return;
      }

      const now = Date.now();
      const records = await listPlayers(room.id);
      const state = await loadGameForRoom(room.id);
      let view: unknown = null;
      if (role === 'moderator') {
        const spectators = await listSpectators(room.id);
        view = state
          ? buildModeratorView(
              room,
              state,
              records,
              await listReconnectRequests(room.id),
              await hasSnapshot(state.id),
              now,
              await listSnapshots(state.id),
              spectators,
            )
          : buildLobbyModeratorView(room, records, await listReconnectRequests(room.id), spectators);
      } else if (role === 'spectator') {
        view = state ? buildSpectatorView(room, state, records, roleAccess, now) : null;
      } else if (playerId) {
        if (state) {
          view = buildPlayerView(room, state, playerId, records, now);
        } else {
          const player = records.find((entry) => entry.id === playerId);
          view = player ? buildLobbyPlayerView(room, player, records) : null;
        }
        if (!view) {
          res.status(401).json({ error: 'unauthorized' });
          return;
        }
      }
      res.json({ role, view });
    }),
  );

  app.get(
    '/api/rooms/:code/state',
    route(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const code = normalizeCode(req.params.code);
      const resolved = await resolveTransportAuth(req, code);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, playerId: resolved.playerId });
        return;
      }
      const { auth } = resolved;
      let { snapshot } = resolved;
      const capture = createPollCapture();
      await touchPresence(auth, snapshot);
      if (snapshot.state && (await tickState(capture.io, snapshot.state)) === 'stale') {
        snapshot = (await loadRoomSnapshot(code, readModeratorToken(req))) ?? snapshot;
      }
      if (snapshot.room.voiceOn) await syncVoice(snapshot.room.id);
      const view = buildView(auth, snapshot, Date.now());
      if (!view) {
        if (auth.role === 'player') {
          res.status(403).json({ error: 'player_removed' });
          return;
        }
        res.status(404).json({ error: 'not_found', reason: 'room_closed' });
        return;
      }
      const version = viewVersion(view);
      res.json({
        role: auth.role,
        version,
        ...(req.header('x-view-version') === version ? { unchanged: true } : { view }),
        events: capture.takeEvents(),
        moderatorAway: isModeratorAway(io, auth, snapshot),
      });
    }),
  );

  app.post(
    '/api/rooms/:code/action',
    route(async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const code = normalizeCode(req.params.code);
      const body = (req.body ?? {}) as { event?: unknown; payload?: unknown };
      const event = typeof body.event === 'string' ? body.event.trim() : '';
      if (!event) {
        res.status(400).json({ error: 'invalid_action' });
        return;
      }
      const resolved = await resolveTransportAuth(req, code);
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error, playerId: resolved.playerId });
        return;
      }
      const { auth } = resolved;
      const capture = createPollCapture();
      await touchPresence(auth, resolved.snapshot);
      if (resolved.snapshot.state) await tickState(capture.io, resolved.snapshot.state);
      const socket = createRequestSocket(auth, `http:${randomUUID()}`, capture);
      const dispatch = createActionDispatcher(capture.io, socket);
      const payload =
        body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
          ? (body.payload as Record<string, unknown>)
          : {};
      const ack = await dispatch(event, payload);
      const events = capture.takeEvents();
      const after = await loadRoomSnapshot(code, readModeratorToken(req));
      if (!after) {
        res.json({ ack, events, closed: true, role: auth.role, view: null });
        return;
      }
      if (after.room.voiceOn) await syncVoice(after.room.id);
      const view = buildView(auth, after, Date.now());
      if (!view && auth.role === 'player') {
        res.status(403).json({ error: 'player_removed', ack, events });
        return;
      }
      res.json({
        ack,
        events,
        closed: false,
        role: auth.role,
        view,
        version: viewVersion(view),
        moderatorAway: isModeratorAway(io, auth, after),
      });
    }),
  );

  app.put(
    '/api/rooms/:code/avatar',
    route(async (req, res) => {
      const resolved = await resolveTransportAuth(req, normalizeCode(req.params.code));
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }
      const { auth, room } = resolved;
      if (!auth.playerId) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      const { picture } = (req.body ?? {}) as { picture?: unknown };
      const data = picture === null ? null : parseAvatar(picture);
      if (picture !== null && !data) {
        res.status(400).json({ error: 'invalid_picture' });
        return;
      }
      const avatar = await setAvatar(room.id, auth.playerId, data);
      await broadcastRoom(io, room.id);
      res.json({ avatar });
    }),
  );

  // Pictures sit in <img> tags, which cannot sign in. Their ids cannot be guessed.
  app.get(
    '/api/avatars/:id',
    route(async (req, res) => {
      const picture = await getAvatar(req.params.id);
      if (!picture) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
      res.end(picture);
    }),
  );

  app.post(
    '/api/rooms/:code/voice/:step(join|ready)',
    route(async (req, res) => {
      const resolved = await resolveTransportAuth(req, normalizeCode(req.params.code));
      if (!resolved.ok) {
        res.status(resolved.status).json({ error: resolved.error });
        return;
      }
      const { auth, room } = resolved;
      if (!room.voiceOn) {
        res.status(409).json({ error: 'voice_off' });
        return;
      }
      if (req.params.step === 'ready') {
        await openMicrophone(auth, room);
        res.json({ ok: true });
        return;
      }
      const ticket = await createVoiceTicket(auth, room);
      if (!ticket) {
        res.status(503).json({ error: 'voice_not_configured' });
        return;
      }
      res.json(ticket);
    }),
  );

  app.post(
    '/api/rooms/:code/reconnect-requests',
    route(async (req, res) => {
      const code = normalizeCode(req.params.code);
      const body = (req.body ?? {}) as { name?: unknown; language?: unknown };
      const name = parseName(body.name);
      const room = await getRoomByCode(code);
      if (!room || !name) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const player = await findPlayerByName(room.id, name);
      if (!player) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const request = await createReconnectRequest(room.id, name, parseLanguage(body.language));
      await broadcastRoom(io, room.id);
      res.status(201).json({ requestId: request.id });
    }),
  );

  app.get(
    '/api/rooms/:code/reconnect-requests/:id',
    route(async (req, res) => {
      const code = normalizeCode(req.params.code);
      const room = await getRoomByCode(code);
      if (!room) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const result = await getReconnectRequest(room.id, req.params.id);
      if (!result) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const response: { status: string; playerId?: string; token?: string } = { status: result.status };
      if (result.playerId) response.playerId = result.playerId;
      if (result.token !== undefined) response.token = result.token;
      res.json(response);
    }),
  );

  app.post(
    '/api/moderator/auth',
    route(async (req, res) => {
      const body = (req.body ?? {}) as { password?: unknown };
      const password = typeof body.password === 'string' ? body.password : '';
      if (!verifyModeratorPassword(password)) {
        res.status(401).json({ error: 'invalid_password' });
        return;
      }
      const session = await createModeratorSession();
      res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
    }),
  );

  app.get(
    '/api/moderator/session',
    route(async (req, res) => {
      if (!(await verifyModeratorSession(readModeratorToken(req)))) {
        res.status(403).json({ error: 'forbidden' });
        return;
      }
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/moderator/logout',
    route(async (req, res) => {
      await revokeModeratorSession(readModeratorToken(req));
      res.json({ ok: true });
    }),
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'not_found' });
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(error);
    if (res.headersSent) return;
    if (error instanceof StorageNotConfiguredError) {
      res.status(503).json({ error: 'storage_not_configured' });
      return;
    }
    res.status(500).json({ error: 'internal_error' });
  });
}

export function createApp(io: Server): express.Express {
  const app = express();
  installApp(app, io);
  return app;
}

import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { randomUUID } from 'node:crypto';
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
  getModeratorSeenAt,
  getPlayerByToken,
  getReconnectRequest,
  getRoomByCode,
  getRoomById,
  getSpectatorByToken,
  hasSnapshot,
  listPlayers,
  listReconnectRequests,
  listSnapshots,
  listSpectators,
  loadGameForRoom,
  loadStats,
  markStalePlayersOffline,
  parseAvatar,
  pruneExpiredRooms,
  removeResult,
  setAvatar,
  touchModerator,
  touchPlayerPresence,
  type RoomRecord,
} from './store.js';
import {
  buildLobbyModeratorView,
  buildLobbyPlayerView,
  buildModeratorView,
  buildPlayerView,
} from './views.js';
import { buildSpectatorView } from './views/spectator.js';
import { broadcastRoom, viewForAuth, type AuthCredentials, type SocketAuth } from './realtime.js';
import { createActionDispatcher, tickRoom } from './socketHandlers.js';
import { hasModeratorSocket } from './socketSupport.js';
import { db, StorageNotConfiguredError } from './db.js';
import { createVoiceTicket, openMicrophone, syncVoice } from './voice.js';
import { createPollCapture, createRequestSocket } from './httpTransport.js';
import {
  createModeratorSession,
  revokeModeratorSession,
  verifyModeratorPassword,
  verifyModeratorSession,
} from './auth.js';

const MODERATOR_GRACE_MS = Number(process.env.MODERATOR_GRACE_MS ?? 15 * 1000);
const PLAYER_STALE_MS = Number(process.env.PLAYER_STALE_MS ?? 15 * 1000);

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

function readTransportCredentials(req: Request): AuthCredentials {
  const playerToken = req.header('x-player-token')?.trim() || undefined;
  const spectatorToken = req.header('x-spectator-token')?.trim() || undefined;
  return {
    moderatorSession: readModeratorToken(req),
    playerToken,
    spectatorToken,
  };
}

type ResolvedAuth =
  | { ok: true; auth: SocketAuth; room: RoomRecord }
  | { ok: false; status: number; error: string; playerId?: string };

async function resolveTransportAuth(req: Request, code: string): Promise<ResolvedAuth> {
  if (!code) return { ok: false, status: 400, error: 'room_code_required' };
  const room = await getRoomByCode(code);
  if (!room || room.expiresAt <= Date.now()) return { ok: false, status: 404, error: 'not_found' };
  const credentials = readTransportCredentials(req);

  const moderatorSession =
    typeof credentials.moderatorSession === 'string' ? credentials.moderatorSession : undefined;
  if (moderatorSession) {
    if (!(await verifyModeratorSession(moderatorSession))) {
      return { ok: false, status: 401, error: 'unauthorized' };
    }
    return { ok: true, auth: { roomId: room.id, code: room.code, role: 'moderator' }, room };
  }

  const playerToken = typeof credentials.playerToken === 'string' ? credentials.playerToken : undefined;
  if (playerToken) {
    const player = await getPlayerByToken(room.id, playerToken);
    if (!player) return { ok: false, status: 403, error: 'player_removed' };
    return {
      ok: true,
      auth: { roomId: room.id, code: room.code, role: 'player', playerId: player.id },
      room,
    };
  }

  const spectatorToken =
    typeof credentials.spectatorToken === 'string' ? credentials.spectatorToken : undefined;
  if (spectatorToken) {
    const spectator = await getSpectatorByToken(room.id, spectatorToken);
    if (!spectator) {
      // The moderator added this watcher to the next game: same token, now a player.
      const player = await getPlayerByToken(room.id, spectatorToken);
      return player
        ? { ok: false, status: 403, error: 'spectator_promoted', playerId: player.id }
        : { ok: false, status: 403, error: 'spectator_removed' };
    }
    return {
      ok: true,
      auth: { roomId: room.id, code: room.code, role: 'spectator', spectatorId: spectator.id },
      room,
    };
  }

  return { ok: false, status: 401, error: 'unauthorized' };
}

async function touchPresence(auth: SocketAuth): Promise<void> {
  if (auth.role === 'moderator') {
    await touchModerator(auth.roomId);
  } else if (auth.role === 'player' && auth.playerId) {
    await touchPlayerPresence(auth.playerId);
  }
}

/**
 * An absent moderator never closes the room: a locked phone or a background tab
 * also stops polling. Rooms end only on `room.leave` or when they expire.
 */
async function isModeratorAway(io: Server, auth: SocketAuth): Promise<boolean> {
  if (auth.role === 'moderator' || hasModeratorSocket(io, auth.roomId)) return false;
  return Date.now() - (await getModeratorSeenAt(auth.roomId)) > MODERATOR_GRACE_MS;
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
      const room = code.length === ROOM_CODE_LENGTH ? await getRoomByCode(code) : undefined;
      if (!room) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      if (room.expiresAt <= Date.now()) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const game = await loadGameForRoom(room.id);
      const players = await listPlayers(room.id);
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
      const room = await getRoomByCode(code);
      if (!room) {
        res.status(404).json({ error: 'not_found' });
        return;
      }
      const game = await loadGameForRoom(room.id);
      if (game && game.phase !== 'LOBBY') {
        // A player who lost their session asks for their seat back; anyone else watches.
        const seated = await findPlayerByName(room.id, name);
        res.status(409).json({ error: seated ? 'name_taken' : 'already_started' });
        return;
      }
      const existingPlayers = await listPlayers(room.id);
      if (existingPlayers.length >= 20) {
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
      await touchPresence(auth);
      const capture = createPollCapture();
      await tickRoom(capture.io, resolved.room.id);
      if (auth.role === 'moderator') {
        await markStalePlayersOffline(resolved.room.id, Date.now() - PLAYER_STALE_MS);
      }
      const room = (await getRoomById(resolved.room.id)) ?? resolved.room;
      const [view] = await Promise.all([viewForAuth(auth, room, Date.now()), room.voiceOn && syncVoice(room.id)]);
      if (!view) {
        if (auth.role === 'player') {
          res.status(403).json({ error: 'player_removed' });
          return;
        }
        res.status(404).json({ error: 'not_found', reason: 'room_closed' });
        return;
      }
      res.json({
        role: auth.role,
        view,
        events: capture.takeEvents(),
        moderatorAway: await isModeratorAway(io, auth),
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
      await touchPresence(auth);
      await tickRoom(capture.io, resolved.room.id);
      const socket = createRequestSocket(auth, `http:${randomUUID()}`, capture);
      const dispatch = createActionDispatcher(capture.io, socket);
      const payload =
        body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
          ? (body.payload as Record<string, unknown>)
          : {};
      const ack = await dispatch(event, payload);
      const events = capture.takeEvents();
      const roomAfter = await getRoomById(resolved.room.id);
      if (!roomAfter) {
        res.json({ ack, events, closed: true, role: auth.role, view: null });
        return;
      }
      const [view] = await Promise.all([
        viewForAuth(auth, roomAfter, Date.now()),
        roomAfter.voiceOn && syncVoice(roomAfter.id),
      ]);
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
        moderatorAway: await isModeratorAway(io, auth),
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

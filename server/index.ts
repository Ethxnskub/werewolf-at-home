import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { ROOM_CODE_LENGTH } from '../shared/constants.js';
import type { Language } from './game/types.js';
import {
  createPlayer,
  createReconnectRequest,
  createRoom,
  findPlayerByName,
  getPlayerByToken,
  getReconnectRequest,
  getRoomByCode,
  getSpectatorByToken,
  createSpectator,
  hasSnapshot,
  listPlayers,
  listReconnectRequests,
  listSnapshots,
  listSpectators,
  loadGameForRoom,
  pruneExpiredRooms,
} from './store.js';
import {
  buildLobbyModeratorView,
  buildLobbyPlayerView,
  buildModeratorView,
  buildPlayerView,
} from './views.js';
import { buildSpectatorView } from './views/spectator.js';
import { broadcastRoom } from './realtime.js';
import { registerSocketHandlers } from './socketHandlers.js';
import {
  createModeratorSession,
  revokeModeratorSession,
  verifyModeratorPassword,
  verifyModeratorSession,
} from './auth.js';

const app = express();
const httpServer = createHttpServer(app);
const allowedOrigins = (process.env.CORS_ORIGIN ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const io = new Server(httpServer, { cors: { origin: allowedOrigins.length > 0 ? allowedOrigins : false } });

registerSocketHandlers(io);

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
app.use(express.json());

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

const requireModerator: RequestHandler = (req, res, next) => {
  if (!verifyModeratorSession(readModeratorToken(req))) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }
  next();
};

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get(
  '/api/rooms/:code',
  route((req, res) => {
    const code = normalizeCode(req.params.code);
    const room = code.length === ROOM_CODE_LENGTH ? getRoomByCode(code) : undefined;
    if (!room) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    if (room.expiresAt <= Date.now()) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const game = loadGameForRoom(room.id);
    res.json({
      code: room.code,
      phase: game ? game.phase : 'LOBBY',
      joinable: !game,
      started: Boolean(game),
      playerCount: listPlayers(room.id).length,
    });
  }),
);

app.post(
  '/api/rooms',
  requireModerator,
  route((req, res) => {
    const body = (req.body ?? {}) as { revealOnDeath?: unknown; amuletOn?: unknown };
    const { room } = createRoom({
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
  route((req, res) => {
    const code = normalizeCode(req.params.code);
    const body = (req.body ?? {}) as { name?: unknown; language?: unknown };
    const name = parseName(body.name);
    if (!name) {
      res.status(400).json({ error: 'name_required' });
      return;
    }
    const room = getRoomByCode(code);
    if (!room) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const game = loadGameForRoom(room.id);
    if (game && game.phase !== 'LOBBY') {
      res.status(409).json({ error: 'already_started' });
      return;
    }
    if (listPlayers(room.id).length >= 20) {
      res.status(409).json({ error: 'room_full' });
      return;
    }
    try {
      const { player, token } = createPlayer(room.id, name, parseLanguage(body.language));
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
  route((req, res) => {
    const code = normalizeCode(req.params.code);
    const body = (req.body ?? {}) as { name?: unknown; language?: unknown };
    const room = getRoomByCode(code);
    if (!room) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const game = loadGameForRoom(room.id);
    if (!game || game.phase === 'LOBBY') {
      res.status(409).json({ error: 'not_started' });
      return;
    }
    const { spectator, token } = createSpectator(
      room.id,
      parseName(body.name),
      parseLanguage(body.language),
    );
    broadcastRoom(io, room.id);
    res.status(201).json({ spectatorId: spectator.id, token, code: room.code, name: spectator.name });
  }),
);

app.post(
  '/api/rooms/:code/session',
  route((req, res) => {
    const code = normalizeCode(req.params.code);
    const body = (req.body ?? {}) as {
      moderatorSession?: unknown;
      playerToken?: unknown;
      spectatorToken?: unknown;
    };
    const room = getRoomByCode(code);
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
    if (moderatorSession && verifyModeratorSession(moderatorSession)) {
      role = 'moderator';
    } else if (playerToken) {
      const player = getPlayerByToken(room.id, playerToken);
      if (player) {
        role = 'player';
        playerId = player.id;
      }
    } else if (spectatorToken) {
      const spectator = getSpectatorByToken(room.id, spectatorToken);
      if (spectator) role = 'spectator';
    }
    if (!role) {
      res.status(401).json({ error: 'unauthorized' });
      return;
    }

    const now = Date.now();
    const records = listPlayers(room.id);
    const state = loadGameForRoom(room.id);
    let view: unknown = null;
    if (role === 'moderator') {
      const spectators = listSpectators(room.id);
      view = state
        ? buildModeratorView(
            room,
            state,
            records,
            listReconnectRequests(room.id),
            hasSnapshot(state.id),
            now,
            listSnapshots(state.id),
            spectators,
          )
        : buildLobbyModeratorView(room, records, listReconnectRequests(room.id), spectators);
    } else if (role === 'spectator') {
      if (!state || !view) view = state ? buildSpectatorView(room, state, records, now) : null;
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

app.post(
  '/api/rooms/:code/reconnect-requests',
  route((req, res) => {
    const code = normalizeCode(req.params.code);
    const body = (req.body ?? {}) as { name?: unknown; language?: unknown };
    const name = parseName(body.name);
    const room = getRoomByCode(code);
    if (!room || !name) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const player = findPlayerByName(room.id, name);
    if (!player) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const request = createReconnectRequest(room.id, name, parseLanguage(body.language));
    broadcastRoom(io, room.id);
    res.status(201).json({ requestId: request.id });
  }),
);

app.get(
  '/api/rooms/:code/reconnect-requests/:id',
  route((req, res) => {
    const code = normalizeCode(req.params.code);
    const room = getRoomByCode(code);
    if (!room) {
      res.status(404).json({ error: 'not_found' });
      return;
    }
    const result = getReconnectRequest(room.id, req.params.id);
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
  route((req, res) => {
    const body = (req.body ?? {}) as { password?: unknown };
    const password = typeof body.password === 'string' ? body.password : '';
    if (!verifyModeratorPassword(password)) {
      res.status(401).json({ error: 'invalid_password' });
      return;
    }
    const session = createModeratorSession();
    res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
  }),
);

app.get(
  '/api/moderator/session',
  route((req, res) => {
    if (!verifyModeratorSession(readModeratorToken(req))) {
      res.status(403).json({ error: 'forbidden' });
      return;
    }
    res.json({ ok: true });
  }),
);

app.post(
  '/api/moderator/logout',
  route((req, res) => {
    revokeModeratorSession(readModeratorToken(req));
    res.json({ ok: true });
  }),
);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'not_found' });
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error);
  if (res.headersSent) return;
  res.status(500).json({ error: 'internal_error' });
});

export async function startServer(): Promise<void> {
  const isProduction = process.env.NODE_ENV === 'production';
  const clientDir = path.resolve(process.cwd(), 'dist/client');
  const clientIndex = path.join(clientDir, 'index.html');

  if (isProduction) {
    app.use(express.static(clientDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        next();
        return;
      }
      res.sendFile(clientIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Moonlit Village server listening on http://localhost:${port}`);
  });

  const pruneTimer = setInterval(pruneExpiredRooms, 10 * 60 * 1000);
  pruneTimer.unref();

  let shuttingDown = false;
  function shutdown(): void {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(pruneTimer);
    io.close(() => {
      httpServer.close(() => {
        process.exit(0);
      });
    });
    setTimeout(() => process.exit(0), 2000).unref();
  }

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

const isEntryPoint = Boolean(process.argv[1]) && path.resolve(process.argv[1]!) === fileURLToPath(import.meta.url);
if (isEntryPoint) {
  await startServer();
}

export { app, httpServer, io };

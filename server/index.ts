import express from 'express';
import { createServer as createHttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { installApp } from './app.js';
import { registerSocketHandlers } from './socketHandlers.js';
import { pruneExpiredRooms } from './store.js';
import { emitSafe } from './realtime.js';
import { cancelModeratorGrace } from './socketSupport.js';

const app = express();
const httpServer = createHttpServer(app);
const allowedOrigins = (process.env.CORS_ORIGIN ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
const io = new Server(httpServer, { cors: { origin: allowedOrigins.length > 0 ? allowedOrigins : false } });

installApp(app, io);
registerSocketHandlers(io);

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
    app.get('/screenshots/', (_req, res) => {
      res.sendFile(path.resolve(process.cwd(), 'public/screenshots/index.html'));
    });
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

  const pruneTimer = setInterval(() => {
    void (async () => {
      try {
        for (const roomId of await pruneExpiredRooms()) {
          cancelModeratorGrace(roomId);
          emitSafe(io, roomId, 'room.closed', { reason: 'expired' });
        }
      } catch {
        // Ignore cleanup errors.
      }
    })();
  }, 10 * 60 * 1000);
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
